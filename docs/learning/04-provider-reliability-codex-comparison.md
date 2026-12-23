# 第四轮：取消、空闲超时与重试 —— provider 的可靠性

> 接续 [第三轮](03-responses-api-provider-codex-comparison.md)。
> 后续：[第五轮 · SessionEvent + ContextBuilder](05-session-events-context-builder-codex-comparison.md)。
> 状态：`ModelProvider` 接收 `AbortSignal`；SSE 解析器支持**事件级 idle timeout**；`ResponsesApiProvider` 增加错误分类、重试、`Retry-After`；CLI 的 Ctrl+C 接到 `AbortController`。
> 仍然没有使用真实 API key 做 live 测试；都是用构造的 SSE / fake fetch 测的。

## 这一轮改了什么

| 文件 | 变化 |
|---|---|
| [`packages/core/src/model.ts`](../../packages/core/src/model.ts#L41) | `ModelStreamOptions { signal?: AbortSignal }`；`ModelProvider.stream(request, options?)` |
| [`packages/core/src/turn.ts`](../../packages/core/src/turn.ts#L26) | `RunTurnInput.signal`，把 signal 传给 `model.stream()`；在阶段之间检查是否已取消 |
| [`packages/llm/src/sse.ts`](../../packages/llm/src/sse.ts#L6) | `SseStreamOptions { signal, idleTimeoutMs }`；`SseIdleTimeoutError`、`SseAbortedError` |
| [`packages/llm/src/responses-api-provider.ts`](../../packages/llm/src/responses-api-provider.ts#L39) | `ResponsesApiError`（`kind`、`retryable`、`status`、`retryAfterMs`）、重试循环、`streamOnce()` |
| [`packages/cli/src/main.ts`](../../packages/cli/src/main.ts#L30) | `AbortController` + `SIGINT`；退出码 130 |
| tests | core 11 个；llm 21 个（sse 5 + responses-api-provider 16） |

## 取消：`AbortSignal`

整条链路：

```text
CLI Ctrl+C
  → AbortController.abort()
  → runTurn(..., { signal })
      ├─ 在每次采样 / 执行工具前检查 aborted
      └─ model.stream(request, { signal })
           → ResponsesApiProvider
             ├─ fetch(..., { signal })
             └─ parseSseStream(..., { signal })
                  └─ abort 时 reader.cancel()，结束挂起的 read
```

`runTurn` 在以下位置检查 `signal.aborted`（抛 `name = "AbortError"` 的错误）：

- 一轮开始前（已取消就不调用模型）；
- 每次 `for step` 开始；
- 一次采样完成后；
- 每个工具调用之前、工具返回之后。

注意：`ToolDefinition.execute(args)` 现在**没有**收到 signal，所以已经开始的工具函数不会被真正打断；只在它返回后停止继续循环。Codex 的取消令牌会传给更多层（子进程、流、锁等）。

### 与 Codex 对比

| | NoesisAtlas | Codex |
|---|---|---|
| 取消类型 | 标准 `AbortSignal` | `tokio_util::sync::CancellationToken`（还有 child token、preempt 等） |
| 取消在哪产生 | CLI 的 SIGINT / 调用方传入 | turn / task 层持有 cancellation token，一直传到流和工具 |
| 流在等待时怎么退出 | abort listener → `reader.cancel()` → 挂起的 read 被唤醒 | `tokio::select!` 分支监听 `tx_event.closed()` 等 |
| 工具执行期间 | 暂不能取消工具本身 | 传 `CancellationToken`，子进程等会响应 |

我们用的是 Web/Node 都有的标准信号，足够 v1；以后给 `ToolDefinition.execute(args, { signal })` 加 context 即可继续传。

## Idle timeout：两次 SSE 消息之间

`parseSseStream(stream, { idleTimeoutMs })` 的语义：

- 计时从「开始等下一条消息」开始；
- 每产出一条 SSE message 之后，**下一次调用 next() 时才重新计时**（消费者处理消息的时间不算）；
- 流里的纯注释 / 心跳行不会重置计时——因为它是事件空闲超时，不是字节空闲超时；
- 超时：`reader.cancel()` 取消底层流，抛 `SseIdleTimeoutError`；
- Provider 默认 `idleTimeoutMs = 30_000`（30 秒），可用构造参数覆盖。

对应 Codex 的：

```rust
timeout(idle_timeout, stream.next())
```

见 [responses.rs:718](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L718)。它同样不是整个请求的总超时。

我们没有做的：总超时、connection timeout、把 timeout 与外部 `AbortSignal` 合并到 fetch 的 signal（现在额外由解析器自己的 timer/reader.cancel 处理）。

## 错误分类与重试

### 错误类型

新增 `ResponsesApiError`：

```ts
class ResponsesApiError extends Error {
  kind:
    | "aborted"
    | "http"
    | "idle_timeout"
    | "incomplete"
    | "network"
    | "response_failed"
    | "stream_error";
  retryable: boolean;
  status?: number;
  retryAfterMs?: number;
}
```

`retryable` 才是重试决策用的字段；`kind` 用于让上层知道发生了什么。当前规则：

| 情况 | kind | retryable |
|---|---|---|
| 调用方 abort | `aborted` | 否 |
| HTTP 401 / 403 / 400 / 404 等 | `http` | 否 |
| HTTP 408、429、5xx | `http` | 是（429 可带 `Retry-After`） |
| fetch 本身抛异常（DNS、连接失败等） | `network` | 是 |
| 等 SSE 消息超时 | `idle_timeout` | 是 |
| 流结束但没收到 `response.completed` | `stream_error` | 是 |
| `response.incomplete` | `incomplete` | 否 |
| `response.failed` | `response_failed` | 只有 `rate_limit_exceeded` / `server_error` / `server_is_overloaded` / `overloaded` 为是 |
| SSE `error` 事件 | `stream_error` | 按 code 的同类白名单 |

### 重试循环

```text
attempt 0
  streamOnce(request, signal)
    成功产生 completed → 结束
    抛错 → toResponsesApiError
         ├─ !retryable / retries >= maxRetries / signal.aborted → 抛出
         ├─ 这次已经 yield 过任何 ModelEvent → 不重试，直接抛出
         └─ 否则：delay = retryAfterMs ?? retryBaseDelayMs × 2^retryIndex
                  retries += 1
                  sleepWithSignal(delay, signal)
                  再试
```

默认值：`maxRetries = 2`（最多 3 次尝试）、`retryBaseDelayMs = 500`（指数退避，无 jitter）。测试里设为 0 以避免等待。

**只字不差地重试的前提是「还没有输出」。** 如果 `text_delta` 已经交给 UI，再重试会让用户看到重复内容；所以一旦 yield 过任意 `ModelEvent`，我们不再自动重试，直接把错误抛给上层。第一轮留下的问题（「流给了一半文字断开，重试时如何避免重复显示？」）在这一版的选择是：不透明重试，宁可报错。

### 与 Codex 对比

| | NoesisAtlas 这一版 | Codex |
|---|---|---|
| 错误表示 | 一个 `ResponsesApiError` 类 + `kind` + `retryable` | `CodexErrorDetails` 大枚举 + `retry_policy()` 映射为 `Never` / `ServerDirected` / `Backoff` / `FallBackToHttp` |
| 重试状态 | 本地 `retries` 变量 | `ResponsesStreamRetryState`（重试次数、连接重试、退避时间分开维护） |
| 服务端建议 | `Retry-After` 的数字秒或 HTTP 日期 → `retryAfterMs` 覆盖延迟 | 同样使用 `Retry-After` / 服务端 deadline；建议只影响等待时间，不扩大重试预算 |
| 成功/失败判定 | 已 emit 事件后不重试 | 有更细的 `saw_output` / sampled_text `reset_for_retry()`、terminal outcome 保护等；部分输出重试有自己的清理逻辑 |
| 终态错误 | HTTP 4xx、incomplete、大多数 response.failed → 不重试 | `is_terminal_sampling_outcome()` 保护 context / usage / budget 等终态 |
| 退避 | 纯指数：base × 2^n | 指数退避 + jitter；服务端建议优先；还有连接级独立重试与上限 |
| 传输回退 | 无 | WebSocket 请求过大 → HTTP fallback，且重置重试预算 |
| 空闲超时 | 自写 parser 的事件级 timer + reader.cancel | `tokio::time::timeout(idle_timeout, stream.next())` |

Codex 相关入口：
- [`handle_response_stream_error`](../../../codex/codex-rs/core/src/responses_retry.rs#L109)
- [`ResponsesStreamRetryState`](../../../codex/codex-rs/core/src/responses_retry.rs)
- [`is_terminal_sampling_outcome`](../../../codex/codex-rs/core/src/responses_retry.rs#L71)
- [`retry_policy`](../../../codex/codex-rs/protocol/src/error.rs#L534)

## 测试

新增/修改的测试覆盖：

- `AbortSignal` 传到 `ModelProvider.stream`；
- 已 abort 的 `runTurn` 不调用模型；
- SSE parser 的 idle timeout（先收到一条消息，等第二条时超时）；
- SSE parser 在挂起 read 时被 abort；
- 可重试 HTTP 503 → 重试并成功；
- 401 不重试（即使 `maxRetries` 很大）；
- `Retry-After: 0` 覆盖 10 秒的 base delay；
- 重试耗尽后抛 `ResponsesApiError`（kind http, status 503）；
- idle timeout 在未输出事件时重试；
- **已经输出 text delta 后断流：不重试，直接报错；**
- 运行中的流被 abort：不重试，抛 aborted；
- 已 abort 时连 fetch 都不发。

## 仍留给后面的

- `ToolDefinition.execute` 的 signal / 取消工具；
- token usage 记账与 token budget；
- 上下文压缩、`ContextBuilder`、`SessionEvent`；
- 重试事件通知 UI（Codex 有 `StreamError` / `Reconnecting... n/max` 事件），以及 jitter；
- 真实 API key 的 smoke test。
