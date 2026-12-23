# 最小 loop → 工具循环：与 Codex 对比（第二轮）

> 后续：[第三轮 · Responses API provider](03-responses-api-provider-codex-comparison.md) 已实现这里列出的下一步。
>
> 当前状态：`packages/core` + `packages/cli`，脚本化模型，**带工具调用的 `for step` 循环**。
> 第一轮只跑通「CLI → core → ModelProvider → 事件 → CLI」；这一轮把原来的 `for i in range(limit)` 和 `run_tool` 加回来了。
> 还没有接真实模型，也没有 `SessionEvent` / `Vault` / evidence。

## 现在的一轮长什么样

```text
runTurn({ model, request, tools, maxSteps = 8 })
  │
  │  messages = copy(request.messages)
  │  yield turn_started
  │
  ├─ for step = 0 .. maxSteps-1:
  │    model.stream({ instructions, messages, tools: request.tools })
  │      ├─ text_delta        → 累计 assistantText，yield assistant_text_delta
  │      ├─ tool_call_complete → 收集 ToolCall
  │      └─ completed         → 本次采样结束
  │
  │    没有收到 completed → throw
  │    把 assistant message（含 toolCalls）追加进 messages
  │
  │    ├─ 没有工具调用 → yield turn_completed，return
  │    └─ 有工具调用：
  │         for each call:
  │           yield tool_call_started
  │           tool = tools.get(call.name)
  │           result = await tool.execute(call.arguments)   （抛错也会变成 error result）
  │           messages.push({ role: "tool", toolCallId, content, isError })
  │           yield tool_call_completed
  │         回到下一轮模型采样
  │
  └─ 所有 step 都还在调工具 → throw "Turn exceeded maxSteps"
```

关键变化：**`completed` 现在只表示“一次模型采样结束”**。要不要继续，由 `runTurn` 看有没有工具调用来决定；只有不需要再采样时才发 `turn_completed`。

## 这一版的文件

| 文件 | 作用 |
|---|---|
| [`packages/core/src/model.ts`](../../packages/core/src/model.ts#L2) | `ToolSpec`、`ToolCall`、`ModelMessage` 三种角色、`ModelEvent`（三种） |
| [`packages/core/src/core-event.ts`](../../packages/core/src/core-event.ts) | `CoreEvent`：新增 `tool_call_started`、`tool_call_completed` |
| [`packages/core/src/tools.ts`](../../packages/core/src/tools.ts#L13) | `ToolDefinition`、`ToolResult`、`ToolRegistry` |
| [`packages/core/src/turn.ts`](../../packages/core/src/turn.ts#L26) | `runTurn()`：工具循环、maxSteps、错误归一化 |
| [`packages/cli/src/model.ts`](../../packages/cli/src/model.ts) | `ScriptedModelProvider`：先要工具，看到工具结果后再给最终回答 |
| [`packages/cli/src/tools.ts`](../../packages/cli/src/tools.ts) | `echoTool`：演示用的工具 |
| [`packages/core/test/turn.test.ts`](../../packages/core/test/turn.test.ts) | 9 个测试（新增工具循环 / 多工具 / 未知工具 / 抛错 / maxSteps） |

## 和 Codex 的一一对应

| 概念 | NoesisAtlas 当前实现 | Codex |
|---|---|---|
| 语义事件 | `ModelEvent`：`text_delta`、`tool_call_complete`、`completed` | [`ResponseEvent`](../../../codex/codex-rs/codex-api/src/common.rs#L201)：增量 delta、`OutputItemAdded/Done(ResponseItem)`、`Completed` 等 |
| 工具调用出现在流里 | `tool_call_complete` 带 `ToolCall { id, name, arguments }` | `OutputItemDone(ResponseItem)` 里的工具调用 item；另有 `ToolCallInputDelta` 流式参数 |
| 一次模型请求 | `ModelRequest { instructions, messages, tools }` | `Prompt` / `build_responses_request` |
| 一轮 | `runTurn()` | `run_turn`（外层 loop） |
| 一次采样 | `for (let step …)` 循环体里的一次 `model.stream()` | `run_sampling_request` |
| 工具声明 | `ToolSpec { name, description, inputSchema }`（JSON Schema 对象） | `ToolSpec`，由 `spec_plan` 决定这一轮暴露哪些 |
| 工具注册 | `ToolRegistry`（Map: name → ToolDefinition） | `ToolRegistry` / `ToolRouter` / handlers |
| 执行 | 顺序 `await tool.execute(args)` | `router` 分发，有并行调度、权限、审批、沙箱 |
| 模型参数没给出工具 / 工具未知 | `isError: true` 的 tool result 交回给模型 | 类似：工具错误以可读输出返回给模型 |
| 工具抛异常 | 捕获后变成 `Tool "x" failed: ...` 的 tool result，turn 继续 | 工具错误分类 / 返回模型 |
| 循环上限 | `maxSteps`（默认 8），超出抛错 | 更完整的 turn/task 控制：取消、token budget、pending input 等 |
| 多工具调用 | `for (const call of toolCalls)` 顺序执行，每个 call 对应一条 tool message | 有并行调度（`parallel.rs`）、进度事件、审批等待等 |
| 假模型 | `ScriptedModelProvider` 看到最后一条是 `role: "tool"` 时给最终回复 | 测试里用构造的 SSE / response stream 驱动事件解析 |
| 历史 | `messages` 只在本次 `runTurn` 内累计；仍是内存中的局部变量 | `ResponseItem[]` 是 canonical 历史，另由 rollout 持久化 |

## 相同的原则

1. **provider 边界**：`runTurn` 不知道 OpenAI、SSE、HTTP，只看到 `ModelEvent`。
2. **语义事件**：delta 给界面显示；完整条目/工具调用给逻辑用。
3. **`completed` 的语义**：它只表示“当前这次模型采样正常结束”，不是“整轮结束”。只有 `runTurn` 判断没有后续动作时才发 `turn_completed`。
4. **工具错误要回给模型，而不是把循环炸掉**：模型能读到 `Tool not found` 或 `Tool "boom" failed: kaput`，然后决定下一步。
5. **loop 可以脱离真实模型测试**：`recordedModel(steps)` 记录每一次 `ModelRequest`，可以直接断言第二次采样里带了 assistant message 和 tool message。

## 这一轮有意简化的地方

| Codex | 我们这一版 | 为什么 / 下一步 |
|---|---|---|
| 对工具参数做严格的 schema 校验 | `echoTool` 里只有一个手写的 `typeof text === "string"` 检查 | 以后再加统一的 zod validator |
| JSON Schema 用于校验 | `inputSchema` 目前只是声明，还没有运行时校验 | 下一步把 `ToolDefinition` 扩成带 validator |
| 工具输出有统一的截断预算 | 没有截断 | 等工具输出可能变长时再加 |
| 工具可并行调用 | 顺序执行 | 先理解循环；并行会带来顺序和取消问题 |
| 工具审批、sandbox、execpolicy | 没有 | NA 不需要 shell；写操作只走 proposal（还没实现） |
| 工具暴露分 direct / deferred | `request.tools` 就是这一轮暴露的全部 | 工具少，先全暴露 |
| 有 idle timeout / 取消 / 重试 | 没有 | 接真实 provider 时补 |
| `ResponseEvent` 有 usage、reasoning 等变体 | 只有 3 种 `ModelEvent` | 按需添加 |
| TUI → app-server → core | CLI 直接 import core | 以后需要远程/多客户端时再加协议层 |
| 历史持久化、context builder | `messages` 只在 `runTurn` 内；CLI 每次只跑一轮 | 下一步做 `SessionEvent` + `ContextBuilder` |

## 这一轮改了哪些老结论

- 第一轮里写的「`completed` 后直接 `turn_completed`」**已经作废**：现在 `completed` 只结束一次采样，是否继续由工具调用决定。
- `ModelRequest` 原来只有 `instructions + messages`，现在多了 `tools`。
- `ModelMessage` 从 `{role, content}` 变成了三种角色：`user`、`assistant`（可带 `toolCalls`）、`tool`（带 `toolCallId`、`content`、`isError`）。

## `ModelEvent` 与 `CoreEvent` 仍然是两层

```text
ModelProvider ──ModelEvent──▶ runTurn ──CoreEvent──▶ CLI / UI
                        │
                        └── tools registry（实际执行工具，结果写回 messages）
```

- `ModelEvent`：provider 端口事件（`text_delta`、`tool_call_complete`、`completed`）。
- `CoreEvent`：应用事件（`turn_started`、`assistant_text_delta`、`tool_call_started`、`tool_call_completed`、`turn_completed`）。

CLI 只处理 `CoreEvent`，不直接调用工具或模型。

## 当前可以运行的命令

```bash
npm test          # 9 个 core 测试
npm run typecheck # 两个包都做类型检查
npm run dev       # 启动 CLI，看脚本模型先调用 echo，再基于结果回答
```

CLI 的大致输出：

```text
你: NoesisAtlas: 我先调用 echo 工具确认一下你的消息。

[tool call] echo {"text":"..."}
[tool result] echo: ...
NoesisAtlas: （这是 ScriptedModelProvider 的最终回复，还没有接入真实模型。）
工具返回了：「echo: ...」
```

## 下一步

1. 用 `ResponsesApiProvider` 实现 `ModelProvider`，把真实 SSE 映射成同一套 `ModelEvent`（`tool_call_complete` 来自 Responses API 的工具调用 item）。
2. 加 `SessionEvent` + `ContextBuilder`：`messages` 不应只是 `runTurn` 内部的局部数组，而应由 session 历史投影出来。
3. 把 `inputSchema` 接上真正的 runtime 校验，并为工具结果加截断 / 预算。
