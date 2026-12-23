# Codex 语义事件：`ResponseEvent` 阅读摘录

> 来源：Codex 本地快照，commit `157d33b49848`。
>
> - `codex-rs/codex-api/src/common.rs`：`ResponseEvent` 类型（原文件第 201 行起）
> - `codex-rs/codex-api/src/sse/responses.rs`：原始 SSE → `ResponseEvent` 的映射（第 440 行）与读流循环（第 701 行）
>
> 这份摘录只保留「流式语义 + 完成条件」相关部分。原代码中的安全策略、Guardian、额度、rate limit、WebSocket 等分支都省略了。
> 想看完整代码时按上面的路径和行号回到 Codex 仓库。

---

## 0. 全景

Codex 把「一次模型请求的流」做成了一条事件流：

```text
HTTP response (bytes of SSE)
        │
        ▼
process_sse_with_treatment      ← 读 SSE、idle timeout、取消
        │  每条 sse.data：serde_json::from_str::<ResponsesStreamEvent>(...)
        ▼
process_responses_event         ← 把 OpenAI 的原始事件翻译成 ResponseEvent
        │  Result<Option<ResponseEvent>, ResponsesEventError>
        ▼
mpsc channel
        │
        ▼
调用方（sampling loop）         ← 只认 ResponseEvent；不认 OpenAI 原始 JSON
```

关键点：**`ResponseEvent` 是 provider 无关的语义事件，不是持久化格式。** 它只在一次请求的生命周期里存在；请求完成后，调用方会把它变成自己的历史（`ResponseItem` 等）。

---

## 1. `ResponseEvent` —— loop 看到的事件

下面是原枚举的裁剪版。变量名保留了原样，字段有删减；`...` 表示省略与学习目标无关的字段。

```rust
pub enum ResponseEvent {
    Created {
        response_id: Option<String>,
        ...
    },

    OutputItemAdded(ResponseItem),
    OutputItemDone(ResponseItem),

    OutputTextDelta(String),
    ToolCallInputDelta {
        item_id: String,
        call_id: Option<String>,
        delta: String,
    },

    ReasoningSummaryDelta { delta: String, summary_index: i64 },
    ReasoningContentDelta  { delta: String, content_index: i64 },

    Completed {
        interrupted: bool,
        response_id: String,
        token_usage: Option<TokenUsage>,
        // 模型是否明确表示自己说完了；有些 provider 不给，所以是 Option
        end_turn: Option<bool>,
        ...
    },

    ServerModel(String),
    RateLimits(RateLimitSnapshot),
    // ...还有 ModelsEtag / ModelVerifications / SafetyBuffering 等产品特化事件
}
```

按用途分成四组：

| 分组 | 事件 | 含义 |
|---|---|---|
| 响应的元信息 | `Created`、`ServerModel`、`RateLimits` | 流开始了；服务端用了哪个模型；限流信息 |
| **增量** | `OutputTextDelta`、`ToolCallInputDelta`、`ReasoningSummaryDelta`、`ReasoningContentDelta` | 模型边生成边吐出的一小段内容，给 UI 显示「正在输入」 |
| **完整条目** | `OutputItemAdded(ResponseItem)`、`OutputItemDone(ResponseItem)` | 一个完整的输出条目（消息、工具调用……）出现了 / 完成了 |
| **终止** | `Completed { … }` | 收到协议层的完成信号 |

注意：**错误不是这个枚举里的一个变体，而是 channel 里的 `Err(ApiError)`**：channel 的类型是 `Result<ResponseEvent, ApiError>`。

还有一个容易误解的点：

> `Completed` 的意思是「这一次模型响应结束了」，**不等于**「这一轮 agent 结束」。

模型可能只是说完一句「我先查一下笔记」并调用 `search_notes`；这时也要收到 `Completed`，然后 loop 执行工具、再发下一次请求。`end_turn` 只是「模型是否表示说完了」的提示，loop 要不要继续还看工具调用、待处理输入等。

---

## 2. 原始 SSE → 语义事件：`process_responses_event`

原函数是一个大 `match event.kind.as_str()`。去掉安全 / 产品特化分支后，骨架如下：

```rust
pub fn process_responses_event(
    event: ResponsesStreamEvent,
) -> Result<Option<ResponseEvent>, ResponsesEventError> {
    match event.kind.as_str() {
        "response.created" => {
            // 取出 response.id
            Ok(Some(ResponseEvent::Created { response_id, ... }))
        }

        "response.output_text.delta" => {
            if let Some(delta) = event.delta {
                return Ok(Some(ResponseEvent::OutputTextDelta(delta)));
            }
        }

        "response.custom_tool_call_input.delta" => {
            // item_id / call_id / delta
            return Ok(Some(ResponseEvent::ToolCallInputDelta { ... }));
        }

        "response.output_item.added" => {
            if let Ok(item) = serde_json::from_value::<ResponseItem>(item_val) {
                return Ok(Some(ResponseEvent::OutputItemAdded(item)));
            }
            debug!("failed to parse ResponseItem from output_item.added");
        }

        "response.output_item.done" => {
            // 同上，但产出 OutputItemDone(item)
        }

        "response.failed" => {
            let error = parse_failed_response(event.response.as_ref());
            return Err(ResponsesEventError::Api(error));
        }

        "response.completed" | "response.incomplete" => {
            let interrupted = event.kind == "response.incomplete";

            if interrupted {
                let reason = /* incomplete_details.reason */;
                if reason == "content_filter" {
                    return Err(... ContentFilter);
                }
                if reason != "interrupted" {
                    return Err(... ResponseIncomplete { ... });
                }
            }

            if let Some(resp_val) = event.response.filter(|v| !v.is_null()) {
                let resp: ResponseCompleted = serde_json::from_value(resp_val)?;
                return Ok(Some(ResponseEvent::Completed {
                    interrupted,
                    response_id: resp.id,
                    token_usage: resp.usage.map(Into::into),
                    end_turn: if interrupted { Some(false) } else { resp.end_turn },
                    ...
                }));
            }
        }

        // 这些事件对语义层没有用：记 trace，然后忽略
        "response.function_call_arguments.delta"
        | "response.output_text.done"
        | "response.content_part.added"
        | "response.content_part.done"
        | "response.in_progress" => {
            trace!("unhandled responses event: {}", event.kind);
        }

        // 未知事件：忽略
        _ => {
            debug!("unhandled responses event: ...");
        }
    }

    // 没有产生语义事件；不是错误
    Ok(None)
}
```

几个值得学的细节：

1. **未知事件不是错误。** 服务端可能新增事件类型，客户端不认识的直接 `Ok(None)`；不能让整个流崩掉。
2. **某些事件「解析失败」也跳过。** 例如 `output_item.added` 的 item 如果解析不了，只记 debug、不返回 Err。但**终止事件**解析失败会变成可重试的 `ApiError::Stream`。
3. **`response.failed` 和 SSE 里的 `error` 会变成 `Err`**，而不是普通事件。
4. **`response.incomplete` 要分 reason：**
   - `content_filter` → 专门的错误；
   - `interrupted` → 仍然产出 `Completed { interrupted: true, end_turn: Some(false) }`；
   - 其他 reason → `ResponseIncomplete` 错误（带 partial output）。
5. **`response.completed` 与 `response.incomplete` 共用同一个 `Completed` 变体**，靠 `interrupted` 标志区分。

---

## 3. 读流循环：什么情况下算结束、什么情况下算失败

这是最值得看的一段（原文件第 701 行起，已做删减）：

```rust
loop {
    let response = tokio::select! {
        biased;
        _ = tx_event.closed() => return,          // 消费方没了 → 立刻停止读流
        response = timeout(idle_timeout, stream.next()) => response,
    };

    let sse = match response {
        Ok(Some(Ok(sse))) => sse,                  // 一条正常 SSE
        Ok(Some(Err(e))) => {
            // SSE 读取错误
            let _ = tx_event.send(Err(ApiError::Stream(e.to_string()))).await;
            return;
        }
        Ok(None) => {
            // 流提前关闭了，但还没收到 Completed
            let error = ApiError::Stream(
                "stream closed before response.completed".into(),
            );
            let _ = tx_event.send(Err(error)).await;
            return;
        }
        Err(_) => {
            // 两次事件之间等太久
            let _ = tx_event
                .send(Err(ApiError::Stream("idle timeout waiting for SSE".into())))
                .await;
            return;
        }
    };

    // JSON 解析失败：记 debug，然后 continue（跳过这一条）
    let event = match serde_json::from_str::<ResponsesStreamEvent>(&sse.data) {
        Ok(event) => event,
        Err(e) => {
            debug!("Failed to parse SSE event");
            continue;
        }
    };

    match process_responses_event(event) {
        Ok(Some(event)) => {
            let is_completed = matches!(event, ResponseEvent::Completed { .. });
            if tx_event.send(Ok(event)).await.is_err() {
                return;                                // 消费方消失 → 停
            }
            if is_completed {
                break;                                 // 收到 Completed 才 break
            }
        }
        Ok(None) => {}                                 // 继续读下一条
        Err(error) => {
            let _ = tx_event.send(Err(error)).await;
            return;
        }
    }
}
```

这张表把「结束条件」说清楚：

| 情况 | 结果 | 是否可能重试 |
|---|---|---|
| 收到 `ResponseEvent::Completed` | 正常结束；退出循环 | — |
| 流在 `Completed` 之前关闭（`Ok(None)`） | `ApiError::Stream("stream closed before response.completed")` | 是（临时断流） |
| `idle_timeout` 内没有任何新事件 | `ApiError::Stream("idle timeout waiting for SSE")` | 是（超时） |
| 消费方 drop / 不读了（`tx_event.closed()`） | 直接 return，不再读 | 否（用户取消） |
| 单条 SSE JSON 解析失败 | 记 log 后跳过该条，继续读 | — |
| `response.failed` / `error` | 类型化 `ApiError` | 看错误类型 |
| `response.incomplete` 且非 `interrupted` | 类型化错误 | 看错误类型 |

注意两个 timeout 的区别：

- `timeout(idle_timeout, stream.next())` 是**两次事件之间的超时**，不是整个请求的总超时。
- 模型慢、思考时间长没关系；只要还在吐事件就继续读。卡住超过 idle 才算超时。

---

## 4. 对照最初级的 loop

你原来的写法：

```text
msg = llm(messages, tools)
if msg.finished: return
```

换成 Codex 的模型：

```ts
for await (const event of model.stream(request, { signal })) {
  switch (event.type) {
    case 'text_delta':
      emitText(event.text);       // UI 增量显示
      break;
    case 'tool_call_complete':
      toolCalls.push(event.call);
      break;
    case 'completed':
      // 这一次模型调用结束；由 loop 决定要不要执行工具、继续下一轮
      finishSampling(event);
      break;
  }
}
// 没有收到 completed 就退出 for-await？
// 对适配器来说应该是一个错误，而不是「正常结束」。
```

把 `ModelProvider.stream()` 理解成一个**异步可迭代对象**，它只负责把流翻译成上面这些事件；loop 不再直接看 OpenAI 的 wire format。

对 NoesisAtlas，`ModelEvent` 可以先只保留 loop 真正需要的东西：

```ts
type ModelEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call_delta'; itemId: string; callId?: string; delta: string }
  | { type: 'tool_call_complete'; callId: string; name: string; arguments: unknown }
  | { type: 'completed'; responseId: string; usage?: TokenUsage; endTurn?: boolean }
```

失败可以走异常（`throw ModelError`）或者 `failed` 事件，二选一即可，关键是**整个系统里只有一种约定**。Codex 用的是 channel 里的 `Err(ApiError)`。

---

## 5. 读完后可以回答的问题

1. 为什么「流关闭了但没收到 `Completed`」不能当成正常结束？
2. 为什么 `idle_timeout` 应该设在「两个事件之间」，而不是整个请求上？
3. `Completed` 为什么不等于「这一轮 agent 结束」？
4. 如果流已经给 UI 发了一半文字然后断掉，重试时怎样避免 UI 上重复显示？——先记下这个问题，它会在之后讲重试策略时出现。
5. 为什么 `ResponseEvent` 不应该直接写进 `evidence.jsonl` 或 session 日志？

如果你想回到原代码，按这个入口读：

| 想看什么 | 位置 |
|---|---|
| `ResponseEvent` 枚举 | [common.rs:201](../../../codex/codex-rs/codex-api/src/common.rs#L201) |
| 原始事件 → 语义事件 | [responses.rs:440](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L440) |
| SSE 读流循环 | [responses.rs:701](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L701) |
| 「流提前关闭」那条错误 | [responses.rs:743](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L743) |
| 收到 `Completed` 才 break | [responses.rs:799](../../../codex/codex-rs/codex-api/src/sse/responses.rs#L799) |

---

## 6. 值得学习的地方（读后提炼）

### A. 边界：原始协议只活在最里层

1. **SSE / OpenAI 的 wire format 只出现在 provider 适配器里。** loop 和 UI 只看 `ResponseEvent` 这种语义事件；换 provider（甚至换传输方式）不用改 loop。
2. **事件是「语义」而不是「字段搬运」。** `ResponseEvent` 的变体名描述的是发生了什么事（`OutputTextDelta`、`Completed`），不是原始 JSON 的 `type` 字符串。
3. **语义事件是临时的。** 它只在一次请求的生命周期里存在，不写进 `evidence.jsonl` / session 日志。持久化之前要先变成我们自己的、与 provider 无关的历史类型。

### B. 事件设计：粒度和完整性分开

4. **三种粒度分开：**
   - 增量 delta（给 UI 实时显示）；
   - 完整条目 `OutputItemAdded/Done`（给逻辑用，比如完整的消息、工具调用）；
   - 生命周期/终止事件（`Created`、`Completed`）。
   业务逻辑应该依赖「完整条目」和终止事件，不应在 delta 上做决定。
5. **“这次响应完成了”和“这轮 agent 结束了”是两件事。** `Completed` 只结束一次模型调用；loop 之后可能还要执行工具、继续下一轮。`end_turn` 只是提示，且可能是 `None`。
6. **响应的结束状态不止「成功/失败」两种。** Codex 显式区分了：
   - 正常完成；
   - `interrupted`（仍然算 `Completed`，但 `end_turn = false`）；
   - `content_filter`、其他 incomplete 原因等错误；
   - 流在读不到 `Completed` 时提前关闭。
7. **对未知事件要宽容。** 不认识的 `type` 直接忽略；单条非终止事件解析失败也可以跳过。但**终止事件**解析失败要当作错误，不能悄悄当成成功。

### C. 完成条件：明确的契约

8. **收到 `Completed` 才算这次模型响应结束。** 流提前关闭不是正常结束，而是 `ApiError::Stream("stream closed before response.completed")`，因为这意味着响应可能被截断了。
9. **idle timeout 说的是「两次事件之间等太久」，不是整个请求最多能多久。** 模型思考慢、但还在吐事件，就应该继续等。
10. **取消要能一路传下去。** Codex 用 `tokio::select!` 监听 `tx_event.closed()`：消费方不读了，读流任务立即 return。在 TypeScript 里对应的就是 `AbortSignal` 传到 `fetch` 和工具执行里。
11. **错误走独立通道，不和内容事件混在一起。** Codex 的 channel 类型是 `Result<ResponseEvent, ApiError>`；`ResponseEvent` 枚举里没有 `Error` 变体。错误该不该重试由更上层按错误类型判断。

### D. 工程上的小习惯

12. **一条事件一个明确含义。** 用枚举的变体名表达语义，而不是一个巨大的结构体里塞一堆 optional 字段。
13. **未知 / 不完整数据的容错要有层次。** 未知事件忽略；非关键数据解析失败跳过并记 log；关键（终止）数据解析失败则返回错误。
14. **事件里带终止上下文。** `Completed` 带 `token_usage`、`response_id`、`end_turn` 等，正常记账和后续判断都有依据，不用再猜。

### E. 不要照搬的部分

- 不建议直接有样学样地加上 `SafetyBuffering`、`GuardianAssessment`、`RateLimits`、`ModelVerifications` 等二十多个产品特化变体；NA 的 `ModelEvent` 只需要 loop 真正会用到的部分。
- 不需要为了这件事一开始就上 `tokio::select!`、`mpsc` 这类并发基础设施；TypeScript 里一个 `AsyncIterable<ModelEvent>` + `AbortSignal` 就够。

---

## 7. 对 NoesisAtlas 的暂定约定（草案）

下面这些先作为写 `ModelProvider` 时的 checklist，等真正动手时再定稿：

1. `ModelProvider.stream(request, { signal }): AsyncIterable<ModelEvent>`；provider 适配器负责把 SSE 翻译成 `ModelEvent`。
2. NoesisAtlas v1 的 `ModelEvent` 先只留：`text_delta`、`tool_call_delta`、`tool_call_complete`、`completed`。错误通过 `throw ModelError` 或 `failed` 事件表达，全项目只选一种约定。
3. 只有 `completed` 表示本次模型响应结束；迭代器在没有 `completed` 的情况下结束，是错误。
4. Provider 适配器负责 idle timeout、取消、错误分类和重试；loop 只看规范化后的结果。
5. `ModelEvent` 不进 session 日志 / `evidence.jsonl`。loop 在消费事件后，把需要记住的东西写成自己的 `SessionEvent` / `Evidence`。
6. 若以后需要给 UI 显示「正在输入」，从 `text_delta` 转发即可；UI 的增量显示不影响 canonical 历史。
