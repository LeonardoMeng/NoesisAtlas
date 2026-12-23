# 第三轮：接入 Responses API —— SSE 适配器与 Codex 对比

> 接续 [第二轮](02-first-loop-codex-comparison.md)。
> 后续：[第四轮 · 取消/超时/重试](04-provider-reliability-codex-comparison.md) 已补上其中一部分。
> 状态：新增 `packages/llm`；`ResponsesApiProvider` 已实现并用本地构造的 SSE 测试，**还没有用真实 API key 跑过真实网络请求**（当前环境没有 `OPENAI_API_KEY`）。
> CLI：设了 `OPENAI_API_KEY` 就用真实 provider；没设就退回 `ScriptedModelProvider`。

## 现在的链路

```text
CLI
  └─ runTurn({ model, request: { instructions, messages, tools }, tools })
       ├─ model.stream(request)                ← 这里是 ModelProvider 端口
       │    └─ ResponsesApiProvider
       │         POST {baseUrl}/responses
       │           { model, stream: true, store: false,
       │             instructions, input, tools, tool_choice, ... }
       │         HTTP bytes
       │           → parseSseStream()           SSE → { event, data }
       │           → JSON.parse(data)
       │           → translateResponseEvent()   Responses JSON → ModelEvent[]
       │           → yield text_delta / tool_call_complete / completed
       ├─ 执行工具，追加 role: "tool" 的 message
       └─ 下一轮采样时，toResponsesInput() 把 messages 再转成 Responses input items
```

职责边界很明确：**OpenAI 的字段名只存在于 `packages/llm`**；`core` 仍只认 `ModelRequest` / `ModelEvent`。

## 这一轮的文件

| 文件 | 作用 |
|---|---|
| [`packages/llm/src/responses-api-provider.ts`](../../packages/llm/src/responses-api-provider.ts#L25) | `ResponsesApiProvider`；请求体映射、事件翻译、HTTP 错误处理 |
| [`packages/llm/src/sse.ts`](../../packages/llm/src/sse.ts#L13) | 手写的最小 SSE 解析器 |
| [`packages/llm/src/index.ts`](../../packages/llm/src/index.ts) | `@noesis/llm` 的公开入口 |
| [`packages/llm/test/responses-api-provider.test.ts`](../../packages/llm/test/responses-api-provider.test.ts) | 请求映射、事件翻译、fake fetch 的流式测试 |
| [`packages/llm/test/sse.test.ts`](../../packages/llm/test/sse.test.ts) | 跨 chunk、中文 UTF-8、CRLF、多行 data 的解析测试 |
| [`packages/cli/src/main.ts`](../../packages/cli/src/main.ts#L10) | 按环境变量选择真实 provider 或脚本化 provider |

## 请求映射：我们的 `ModelRequest` → Responses API

| 我们的字段 | Responses API body | 说明 |
|---|---|---|
| `instructions` | `instructions` | 教学 skill / system prompt 暂时由 CLI 放进去 |
| `messages` | `input` | 逐项映射，见下表 |
| `tools` | `tools` | 扁平函数工具：`{ type: "function", name, description, parameters, strict: false }` |
| — | `model` | 来自 `ResponsesApiProviderOptions.model` |
| — | `stream: true` | 只用流式模式 |
| — | `store: false` | 不把请求交给 OpenAI 存储 |
| — | `tool_choice: "auto"` | 有工具时还设了 `parallel_tool_calls: true` |

`messages` → `input` 的映射：

| `ModelMessage` | Responses API input item |
|---|---|
| `{ role: "user", content }` | `{ type: "message", role: "user", content: [{ type: "input_text", text }] }` |
| `{ role: "assistant", content }`（非空） | `{ type: "message", role: "assistant", content: [{ type: "output_text", text }] }` |
| `assistant.toolCalls[]` | `{ type: "function_call", call_id, name, arguments: JSON.stringify(...) }` |
| `{ role: "tool", toolCallId, content, isError }` | `{ type: "function_call_output", call_id, output }`；`isError` 时加 `Error: ` 前缀 |

这一步印证了「请求是投影」：`messages` 是我们自己的会话视图，每次请求前才翻译成 OpenAI 的 input item 形状。`assistant + toolCalls` 被拆成 assistant message 和 function_call item，`tool` 被拆成 function_call_output。

### 与 Codex 的差别

- Codex 的 [`ResponsesApiRequest`](../../../codex/codex-rs/codex-api/src/common.rs#L419) 字段多得多：`service_tier`、`reasoning`、`prompt_cache_key`、`text`、`include`、`client_metadata` 等；由 [`build_responses_request_base`](../../../codex/codex-rs/core/src/client.rs#L1411) 从 `Prompt`（历史、工具、模型能力）组装。
- Codex 的 input 是 `ResponseItem[]`，包含 reasoning、compacted、更多工具类型等；我们只有 message / function_call / function_call_output。
- Codex 会把 base instructions 作为受控片段组装进 input；我们先用顶层 `instructions` 字段，等以后做真正的 `ContextBuilder` 再调整。
- Codex 的 tools 是预序列化的 raw JSON（含 tool search、namespace、deferred 等）；我们直接把 `ToolSpec.inputSchema` 当 `parameters`。
- 相同：`stream: true`、`store: false`、`tool_choice: "auto"`，以及工具结果通过 `function_call_output` 回传。

## 事件映射：Responses SSE → 我们的 `ModelEvent`

实现位置：[translateResponseEvent](../../packages/llm/src/responses-api-provider.ts#L162)。

| Responses SSE 的 `type` | 我们的 `ModelEvent` |
|---|---|
| `response.output_text.delta` | `{ type: "text_delta", text: delta }` |
| `response.output_item.done`，且 `item.type === "function_call"` | `{ type: "tool_call_complete", call: { id: call_id, name, arguments } }` |
| `response.completed` | `{ type: "completed" }` |
| `response.failed` | 抛错：`Responses API failed: <code>: <message>` |
| `response.incomplete` | 抛错：`Responses API incomplete: <reason>` |
| `error` | 抛错：`Responses API stream error: <code>: <message>` |
| 其他（`response.created`、`output_item.added`、reasoning delta……） | 忽略，继续读流 |

几个点：

1. **工具参数不从 delta 拼。** `response.function_call_arguments.delta` 被忽略；**只等 `response.output_item.done` 里的完整 function_call item**，再 `JSON.parse(item.arguments)` 成 `arguments` 对象。Codex 保留的是原始 arguments 字符串，之后再在工具处理处解析；我们提前在 adapter 里解析好了。
2. **`completed` 的语义与 Codex 一致：** 只有收到 `response.completed` 才 `return`；流结束还没收到就抛 `Model stream ended before 'completed'`。
3. **与 Codex 的一处差异：** Codex 对 `response.incomplete` 分 reason，`interrupted` 会变成带 `interrupted: true` 的 `Completed`；我们目前把所有 incomplete 都当错误。等需要「被打断」语义时再加。
4. **未知事件忽略**、单条 SSE JSON 解析失败跳过——跟 Codex 的容错方向一致；如果之后没收到 completed，仍然会失败。
5. **HTTP 非 2xx** 在读 SSE 之前就抛错，带 status、statusText 和响应正文前 500 字符。

## SSE 解析：和 Codex 用的 `eventsource_stream` 相比

Codex 用 `eventsource_stream::Eventsource`（见 [responses.rs](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L709)）读 SSE，之后还有 idle timeout、消费者消失检测、错误分类、chunked 响应排空等处理。[`process_sse_with_treatment`](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L701) 是这段。

我们手写了 [`parseSseStream`](../../packages/llm/src/sse.ts#L13)，支持：

- 把字节流按行缓冲，不假设一个 chunk 就是一条事件；
- `TextDecoder(..., { stream: true })` 处理跨 chunk 的 UTF-8 字符；
- `\n` 或 `\r\n`；
- 多行 `data:` 用 `\n` 拼接；
- 忽略注释行（`: ...`）和不知道的字段；
- 末尾没有空行也把最后一条事件发出来。

**没有**实现：`id` / `retry` 字段、自动重连、idle timeout、`AbortSignal` 取消、HTTP 连接复用、`[DONE]` 之外的各种尾部排空。`[DONE]` 被忽略，因为我们只认 `response.completed`。

## 测试方式与 Codex 的相似处

- 我们**没有**真实 API key，所以没有跑 live 请求。测试用注入的 `fetch` 返回 `new Response(ReadableStream)`，流里是手写的 Responses SSE JSON——这和 Codex 用构造的 SSE fixture 测 `process_responses_event` 是同一个思路。
- 覆盖：请求体映射、user / assistant / function_call / function_call_output 的转换、文本 delta、function_call item、completed、HTTP 401、提前断流、`response.failed`、未知事件。
- 测试总数：`@noesis/core` 9 个；`@noesis/llm` 12 个。

## 这一轮学到的/可以复用的点

1. **Adapter 很薄但工作不少：** 请求映射、流解析、错误规整，都是适配器的事；loop 完全不知道 SSE。
2. **一次模型调用的完成条件是一个契约**，不是在任意位置遇到 `return` 就算结束。
3. **模型消息和 transport 消息不是一套类型。** `ModelMessage`（我们的）→ Responses `input` → SSE event → `ModelEvent`，每一层只在自己一层翻译。
4. **把工具调用塞回请求时，`call_id` 是关联键。** `function_call` 与 `function_call_output` 必须成对，`assistant.toolCalls` 也要进入历史（否则下一次请求里模型不知道自己调过工具）。
5. **未知事件要跳过，终止事件不能悄悄丢。**

## 还没做（下一步候选）

| 缺口 | Codex 对应 | 何时做 |
|---|---|---|
| `AbortSignal`、idle timeout、重试 / 退避 | `process_sse_with_treatment`、`responses_retry.rs` | 下一步 |
| 类型化错误（`ApiError` 枚举 → 是否可重试） | `CodexErrorDetails` / `RetryPolicy` | 下一步 |
| token usage / 记账 | `Completed { token_usage }` | 有预算时 |
| reasoning delta、更多 output item 类型 | `ResponseEvent` 的完整枚举 | 按需 |
| `response.incomplete` 的 `interrupted` 语义 | `Completed { interrupted }` | 按需 |
| session 历史、`ContextBuilder` | `ResponseItem[]` 持久历史 + request 投影 | 下一个里程碑 |
| 工具参数增量流 | `ToolCallInputDelta` | 按需 |
| 真实 API 日志 / 调试 | telemetry、SseTelemetry | 之后 |

CLI 当前的使用方式：

```bash
# 不设 key：ScriptedModelProvider + echo 工具
npm run dev

# 设置 key：真实 ResponsesApiProvider
OPENAI_API_KEY=sk-... NOESIS_MODEL=gpt-4.1-mini npm run dev
# 可选：NOESIS_BASE_URL=https://api.openai.com/v1
```
