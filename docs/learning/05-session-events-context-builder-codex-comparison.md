# 第五轮：SessionEvent + ContextBuilder —— 历史是 canonical，请求是投影

> 接续 [第四轮](04-provider-reliability-codex-comparison.md)。
> 后续：[第六轮 · Vault + SessionLog 持久化](06-vault-session-log-codex-comparison.md)。
> 这一轮没有加新功能，而是改数据流：`messages` 不再由 CLI 每次手工拼，也不再只活在 `runTurn` 内部。
> `Session.events` 是进程内的 canonical history；`buildModelRequest()` 每轮从它投影出 `ModelRequest`。

## 之前的问题

前四轮里，调用方的主要调用方式是这样的：

```ts
const request = {
  instructions: INSTRUCTIONS,
  messages: [{ role: "user", content: userInput }],
  tools: tools.specs(),
};
runTurn({ model, request, tools });
```

`runTurn` 内部把 assistant message、tool message 追加到一个局部 `messages` 数组里，一轮结束后这个数组就没了。所以：

- CLI 只能单轮；
- 下一轮不会记得上一轮；
- 「历史」不是一个有名字的对象，只是一次函数调用里的临时变量。

## 现在的形状

```text
CLI REPL
  session = new Session()

  for each user line:
    runTurn({ model, session, userInput, instructions, tools, signal })
      │
      ├─ session.append({ type: "user_message", content })
      │
      ├─ buildModelRequest({ instructions, session, tools })
      │    └─ messages: session.events.map(toModelMessage)   ← projection，新的数组
      │    → model.stream(request)
      │
      ├─ 收到 completed → session.append({ type: "assistant_message", content, toolCalls? })
      │
      ├─ 有工具调用：
      │    session.append({ type: "tool_result", toolCallId, toolName, content, isError })
      │    → 再 buildModelRequest() → 再采样
      │
      └─ 没有工具调用 → turn_completed
```

`buildModelRequest()` 不改 session，它每次返回一个新的 `ModelRequest`（新的 messages 数组）。
CLI 不再自己拼 `messages`，也不直接碰 `ModelProvider` / 工具。

## 新文件与新类型

### `packages/core/src/session.ts`

```ts
export type SessionEvent =
  | { type: "user_message"; content: string }
  | { type: "assistant_message"; content: string; toolCalls?: ToolCall[] }
  | {
      type: "tool_result";
      toolCallId: string;
      toolName: string;
      content: string;
      isError: boolean;
    };
```

`Session` 是一个很薄的容器：`append(event)` + `events`（readonly view）。这是 v0：

- 没有 id / timestamp；
- 只在内存里；
- 还没有持久化（等 `Vault`）。

### `packages/core/src/context.ts`

- `toModelMessage(event)`：把每一条 `SessionEvent` 投影成 `ModelMessage`。
- `buildModelRequest({ instructions, session, tools })`：产出 `ModelRequest`。

对应关系：

| SessionEvent | 投影出来的 ModelMessage |
|---|---|
| `user_message` | `{ role: "user", content }` |
| `assistant_message` | `{ role: "assistant", content, toolCalls? }` |
| `tool_result` | `{ role: "tool", toolCallId, content, isError }` |

`toolName` 留在 session 里用于审计，不投影给模型（`ModelMessage` 的 tool role 只有 `toolCallId/content/isError`）。

### `runTurn()` 的签名变了

```ts
export interface RunTurnInput {
  model: ModelProvider;
  session: Session;
  userInput: string;
  instructions: string;
  tools?: ToolRegistry;
  maxSteps?: number;
  signal?: AbortSignal;
}
```

以前是 `request: ModelRequest`（调用方给好 messages）；现在给它 `session` 和 `userInput`，它自己：

1. `throwIfAborted` 后 append `user_message`；
2. 每步 `buildModelRequest`；
3. `completed` 后 append `assistant_message`（如果没有 `completed`，不 append 部分输出）；
4. 工具结果 append `tool_result`；
5. 回到第 2 步。

**关键不变量：** 一次采样的 delta 只在内存里流给 UI，不一条条写进 history；history 里写的是完整 assistant message。`SessionEvent` 是事实，`CoreEvent` 是通知，`ModelEvent` 是 provider 端口事件，三者没有合并。

### CLI 变成多轮 REPL

`packages/cli/src/main.ts` 用 `readline` 的 async iterator：

```text
NoesisAtlas REPL — 输入 /exit 退出，Ctrl+D 结束。
你: ...
你: ...
```

同一个进程里 `session` 一直在，所以第二轮读的请求会包含第一轮的 user + assistant（如果有 tool call，还有 tool result）消息。

- `/exit` / `/quit` / Ctrl+D：退出；
- 回答过程中 Ctrl+C：abort 当前这一轮，之后可以继续输入（进程还在）；
- 每次 `runTurn` 都传入一个新的 `AbortController` 的 signal；
- 注意：**进程退出后 session 就丢了**——持久化还没有做。

## 与 Codex 对比

| 概念 | NoesisAtlas 这一版 | Codex |
|---|---|---|
| canonical history | `Session.events: SessionEvent[]`（内存中） | `ResponseItem[]`，由 session 管理并写入 rollout |
| history 的类型 | 我们自己的 `SessionEvent` 联合 | `ResponseItem`（message、reasoning、function_call、function_call_output……） |
| 投影 | `buildModelRequest()` → provider-independent `ModelRequest` | `Prompt` + `build_responses_request()` → `ResponsesApiRequest` |
| 谁 append history | `runTurn` 在事件点 append | `run_turn` / sampling / tool runtime 通过 session 记录 |
| 工具调用在历史里 | `assistant_message.toolCalls`，`tool_result` | `FunctionCall` item，`FunctionCallOutput` item |
| 流式 delta 进 history 吗 | 不进：只写完整 `assistant_message` | 不进：`ResponseEvent::OutputTextDelta` 只是流；`ResponseItem` 是完整 output item |
| 持久化 | 无（进程内） | rollout JSONL + rollout/thread store，可 resume / fork |
| event 元数据 | 暂无 id / at | 有 item id、call id、turn/thread id 等 |
| context 里还有什么 | 只有 instructions + messages + tools | 还有 developer instructions、skills、环境上下文、compaction 等 |
| 用户输入的连续性 | REPL 调 `runTurn`，session 在进程内保留 | TUI 通过 app-server 管理 thread；同一 thread 的多轮输入进入持久 session；还有 turn 进行中排队 / steer |
| 客户端边界 | CLI 直接 import core | TUI → app-server(JSON-RPC) → core |

共同的思想：

1. **只把完整事实写进 history。** delta 是临时输出，不是历史。
2. **history 不带着 provider 字段。** `SessionEvent` → `ModelMessage` → （在 provider 里）→ Responses input。
3. **下一轮采样永远从 history 重新投影**，不在旧 request 上原地改。
4. **工具调用和工具结果必须成对记录**（`call_id`），否则下一轮模型不知道之前发生了什么。

## 这次验证了什么

新增 [context.test.ts](../../packages/core/test/context.test.ts)：

- 三种 `SessionEvent` 都能投影成对应的 `ModelMessage`；
- `buildModelRequest` 返回快照：之后 append session 不会改已经构造的 request。

[turn.test.ts](../../packages/core/test/turn.test.ts) 现在共有 12 个测试，新增/调整的关键行为：

- 一轮结束后，`session.events` 里是 user_message + assistant_message；
- 工具循环后，第二次 `model.stream()` 收到的 messages 精确包含 user → assistant(toolCalls) → tool；
- 多轮：第二次请求的 messages 是 `[user1, assistant1, user2]`，且第一轮的 request 快照没有被后面的 append 改掉；
- 已经 aborted 时，**不调用模型、也不 append 用户消息**；
- 流缺 `completed` 时不会把不完整的 assistant 文本写进 session。

测试计数：core 14 个，llm 21 个；`npm run typecheck`、`npm test` 全绿。

手动：

```bash
printf '第一句话\n第二句话\n/exit\n' | npm run dev
```

两轮都跑通了；第二轮请求里自动带上了第一轮的 session 历史（见上述多轮测试）。

## 下一步

- 给 `SessionEvent` 加 id / timestamp，并接 `Vault` 把 session 日志 append-only 地写进磁盘（`sessions/<id>.jsonl`），启动时可以回放；
- 之后才是 evidence / proposal / mastery 的领域层；
- `ContextBuilder` 现在只是 `session.events.map(...)`，以后要加教学 skill、学习状态摘要和相关笔记的投影与 token 预算。
