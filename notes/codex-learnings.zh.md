# Codex 源码学习笔记：可迁移到生产的工程实践

> 基于公开仓库 `openai/codex` 的本地快照，commit `157d33b498`（2026-12-22）。
> 目标读者：正在自研 LLM agent / coding agent 的工程师。
> 这不是源码导读，只记录「如果我要写一个生产级 agent，Codex 有哪些设计值得抄」。

## 0. 读之前

- 体量：177 个 Cargo workspace 成员，约 6700 个 `.rs` 文件、275 万行 Rust（含大量测试）。**不要通读**。
- 大致分层：前端（`cli` / `tui` / `exec` / `app-server`）→ 契约与协议（`protocol`、`app-server-protocol`）→ `codex-core` 引擎 → 领域 crate（安全、存储、模型接入……）。
- 一个关键事实：TUI 并不直接依赖 `codex-core`，它通过 `app-server-client` + `app-server-protocol` 调 app-server，再由 app-server 调 core。默认是 in-process 的 app-server，也可以连远程 daemon。
- 仓库里的 docs 很多只是指向官网的链接；真正有用的资料是源码注释、各 crate 的 `Cargo.toml` 依赖列表，以及测试。

---

## 1. 速览：最值得借鉴的 10 个点

| # | 模式 | 一句话 | 详细见 |
|---|---|---|---|
| 1 | 错误分类 + 重试策略表 | 把错误映射成有限几种策略，而不是各处 `catch` 后重试 | [§2.4](#24-错误分类--重试策略表) |
| 2 | 语义化流式事件 | SSE 先解析成业务事件，并明确「什么才算完成」 | [§2.3](#23-流式响应--语义事件) |
| 3 | 请求是历史的投影 | 历史是唯一事实来源，请求只是按 provider / model 生成的副本 | [§2.1](#21-历史是-canonical请求是投影) |
| 4 | token 账本与压缩闭环 | 每次响应记账，发送前检查预算，超限走压缩 | [§2.6](#26-token-预算与上下文压缩闭环) |
| 5 | 显式回合状态机 | Session / Turn / Task + `CancellationToken` + 输入队列 | [§3](#3-回合循环与状态机) |
| 6 | 工具的全生命周期 | 声明 → 暴露 → 校验 → 审批 → 执行 → 截断 → 遥测 | [§4](#4-工具系统) |
| 7 | 指令分层与预算 | AGENTS.md 逐层合并、按字节限额、提示词是受控模板 | [§5](#5-上下文指令与提示词工程) |
| 8 | 权限两轴 | 沙箱策略 × 审批策略，OS 级强制，规则可配置可测试 | [§6](#6-权限与安全) |
| 9 | 协议作为产品边界 | app-server JSON-RPC + 类型代码生成，UI 可替换可远程 | [§7](#7-协议与客户端边界) |
| 10 | 持久化事件日志 | append-only rollout + SQLite 派生索引 + 存储无关接口 | [§8](#8-持久化与恢复) |

如果每个领域只做一件事：模型层做「错误分类 + 语义流式事件」，agent 层做「显式状态机 + 可取消」，上下文层做「token 预算」，工具层做「统一权限闸门」。

---

## 2. 模型 API 交互层

这一层是 agent harness 里最值得先读的部分，和具体模型无关的通用设计很多。

### 2.1 历史是 canonical，请求是投影

看 [`core/src/client_common.rs`](../codex-rs/core/src/client_common.rs) 的 `Prompt`：它把一次采样需要的全部输入收在一起——`input`（历史 `ResponseItem`）、`tools`、`base_instructions`、`output_schema`、`parallel_tool_calls`、`prompt_cache_ttl`。

[`core/src/client.rs`](../codex-rs/core/src/client.rs) 的 `build_responses_request` 再把它和 `model_info`、reasoning effort 等组合成 [`ResponsesApiRequest`](../codex-rs/codex-api/src/common.rs)。

值得抄的细节：

- 代码里有一条明确原则：对 provider 不兼容的字段处理**只改请求副本，持久化的历史不动**。
- 请求字段显式且集中：`model`、`stream`、`input`、`tools`、`tool_choice`、`parallel_tool_calls`、`reasoning`、`text`（verbosity / JSON schema）、`service_tier`、`include`、`prompt_cache_key`、`client_metadata`。
- 这是一个纯函数式的边界：`build_request(history, model_capabilities, options) -> request`，可以用快照测试固定行为。

### 2.2 模型能力驱动请求形状

是否支持 verbosity、是否用精简工具格式（`use_responses_lite`）、是否允许 `parallel_tool_calls`、如何设置 reasoning，都由 `ModelInfo` 这类能力元数据决定，而不是散落在业务代码里的 `if model == ...`。

```rust
// 结构示意
struct ModelInfo {
    slug, context_window, max_output_tokens,
    support_verbosity, use_responses_lite, ...
}
```

### 2.3 流式响应 → 语义事件

[`ResponseEvent`](../codex-rs/codex-api/src/common.rs) 这个枚举值得直接照着设计：

```
Created / OutputItemAdded / OutputItemDone / OutputTextDelta
ToolCallInputDelta / ReasoningSummaryDelta / ReasoningContentDelta
Completed { response_id, token_usage, end_turn } / ServerModel / RateLimits ...
```

[`codex-api/src/sse/responses.rs`](../codex-rs/codex-api/src/sse/responses.rs) 里的生产细节：

- **未知事件忽略，解析失败跳过并记 debug，不让流崩溃**；但 `response.failed` / `error` 会转成类型化错误。
- **明确的终止语义**：流在 `response.completed` 前关闭 = 可重试的 `Stream` 错误；`response.incomplete` 按 reason 分支（`content_filter` 等特殊处理）；收到 `Completed` 才结束。
- **idle timeout 管的是「两次事件之间」而不是整个请求的总时长**：`tokio::time::timeout(idle_timeout, stream.next())`。模型思考慢一点没关系，卡住超过 idle 才算异常。
- **消费者消失就停**：`tokio::select!` 里带 `tx_event.closed()`，取消后不再读。
- chunked 响应在完成后还会短暂把 `[DONE]` 尾部排干，让 HTTP/1.1 连接能回池复用。

### 2.4 错误分类 → 重试策略表

[`protocol/src/error.rs`](../codex-rs/protocol/src/error.rs) 的 `CodexErrorDetails` 是一个类型化错误大枚举，`retry_policy()` 把它映射成四类：

| 策略 | 含义 | 例子 |
|---|---|---|
| `Never` | 不可重试 | context window exceeded、invalid request、auth/policy 拒绝、额度用完、model not found |
| `ServerDirected` | 按服务端建议 | overloaded、429 的 `Retry-After` |
| `Backoff` | 指数退避 + jitter | 流中断、超时、5xx、连接失败 |
| `FallBackToHttp` | 换传输 | WebSocket 请求过大 |

[`core/src/responses_retry.rs`](../codex-rs/core/src/responses_retry.rs) 实现细节：

- 优先使用 `Retry-After` / 服务端 deadline，否则指数退避；jitter 为 0.9–1.1。
- **服务端建议只影响等待时间，不扩大重试预算**；重试次数来自 provider 配置（`stream_max_retries`）。
- 连接失败有独立的退避（5s 起，翻倍，封顶 60s，另一个可选策略是连接级无限重试）；WebSocket → HTTP 回退后重试计数重置。
- **终态错误要跨重试、跨压缩 fallback 保持终态**（`is_terminal_sampling_outcome`），不能被下一层「重新开始」洗掉。
- 用户可见的 `Reconnecting... n/max` 事件和内部重试分离，短重连不打扰用户。

### 2.5 超时、取消与连接复用

- 每个 SSE poll 用 idle timeout，而不是一个覆盖全程的总超时。
- 读流任务与消费方通过 mpsc 通道相连；消费方 drop 后立即退出。
- HTTP 连接池按会话复用；WebSocket 连接按 turn 复用。
- [`responses_websocket.rs`](../codex-rs/codex-api/src/endpoint/responses_websocket.rs) 更进阶：
  - 同一 turn 内用 `previous_response_id` 只发送**新增的 input**，而不是每轮重发全量历史；
  - 可以 prewarm 连接（`generate=false`）；
  - 请求属性变了（model / tools / reasoning / input 前缀不匹配）就不做增量，回退到全量（有 `NonIncrementalReason` 分类表）；
  - 通过 `x-codex-turn-state` 等响应头做 sticky routing；
  - auth owner 变化时丢弃缓存连接；
  - 任何失败仍可回退 HTTP SSE。

### 2.6 token 预算与上下文压缩闭环

- 每次 `Completed` 的 `usage` 都会记账：`input_tokens`、`cached_input_tokens`、`cache_write_input_tokens`、`output_tokens`、`reasoning_output_tokens`、`total_tokens`（[`protocol.rs`](../codex-rs/protocol/src/protocol.rs) 的 `TokenUsage`）。
- [`session/context_window.rs`](../codex-rs/core/src/session/context_window.rs) 计算当前活跃上下文、auto-compact 阈值、剩余窗口；sampling 前后都会检查。
- **`ContextWindowExceeded` 不重试**，而是触发压缩 / 换新窗口（[`compact.rs`](../codex-rs/core/src/compact.rs)）；压缩本身也是一次模型请求，有自己的重试策略（`LocalCompaction` / `RemoteCompactionV2`），并有「已压缩过」防循环。
- [`codex-api/src/rate_limits.rs`](../codex-rs/codex-api/src/rate_limits.rs) 从响应头解析 rate-limit snapshot 并回传 UI。

### 2.7 provider 抽象与认证

- [`model-provider-info/src/lib.rs`](../codex-rs/model-provider-info/src/lib.rs) 把 base URL、auth、重试次数、超时、`WireApi` 收进 provider 配置。
- 这个版本里 `WireApi` 只剩 `Responses`，`wire_api = "chat"` 已明确报错移除。
- 请求带 `session-id` / `thread-id` 头、`prompt_cache_key`（缓存亲和）、turn metadata（归因）。
- API key 和 ChatGPT 登录 token 走同一套 auth provider；认证状态变化会使缓存连接失效。

### 2.8 可观测性

- [`codex-api/src/telemetry.rs`](../codex-rs/codex-api/src/telemetry.rs) 的 `SseTelemetry` 对每次 poll 的耗时 / 结果埋点；还有 WebSocket telemetry、`engine_timing`、retry 的 tracing event。
- 每条请求应该能回答：重试几次、每次多久、TTFT、token 花在哪、错误是哪一类。

### 2.9 这一层不必照抄的

- OpenAI 产品特有的逻辑：ChatGPT 账号体系、cyber policy、guardian、safety buffering、额度 / 计费、`responses_lite`。
- WebSocket prewarm、sticky routing 这类每个 turn 省一点延迟的复杂优化，等你确实有延迟压力再说。

---

## 3. 回合循环与状态机

### Codex 的做法

核心在 [`core/src/session/`](../codex-rs/core/src/session) 和 [`core/src/tasks/`](../codex-rs/core/src/tasks)。

- `tasks/` 把任务类型拆开：`RegularTask`、`CompactTask`、`ReviewTask`、`UserShellCommandTask`，都实现同一个 `SessionTask` trait：

  ```rust
  trait SessionTask {
      fn kind(&self) -> TaskKind;
      fn span_name(&self) -> &'static str;
      fn on_admitted(&self, ctx: &TurnContext) {}
      fn run(self, session, ctx, input, cancellation_token) -> Future<Output = SessionTaskResult>;
  }
  ```

- [`core/src/state/active_turn.rs`](../codex-rs/core/src/state/active_turn.rs) 的 `RunningTask` 持有：`CancellationToken`、`AbortOnDropHandle`、待处理输入队列、admission、span、timer……
- [`core/src/session/input_queue.rs`](../codex-rs/core/src/session/input_queue.rs) 把「轮次进行中新的用户输入」做成一等公民：可以排队，也可以作为 steer 注入当前 turn（`is_steer`）。
- 中断走 `CancellationToken`，任务返回 `CodexErr::TurnAborted`，不是抛异常。
- 重试是状态（`ResponsesStreamRetryState`），不是递归调用。
- turn 结束要写回 outcome、usage、事件，后续 resume 才能重建。

### 可借鉴

- 把 agent 写成显式的状态机 / 任务循环，而不是递归。
- 全链路传 cancellation，取消时要释放流、子进程、锁。
- 「运行中收到新输入」要设计成队列 / steer，而不是拒绝或硬中断。
- 不同任务（普通对话、压缩、review、用户 shell）用同一种 task 抽象承载，但各有自己的 prompt / 权限。
- 传输层重试（同一次请求重建）与任务层重试要分层，别混。

---

## 4. 工具系统

### Codex 的做法

在 [`core/src/tools/`](../codex-rs/core/src/tools)：

- `spec_plan.rs` 决定「这一轮给模型看哪些工具」；`registry.rs` 管注册；`router.rs` 解析模型给出的调用并分发；`handlers/` 每个工具一个实现；`parallel.rs` 调度并行工具调用。
- [`ToolExposure`](../codex-rs/tools/src/tool_executor.rs) 区分 `Direct` / `Deferred` / `DirectModelOnly` / `DeferredModelOnly`：**常用工具首轮暴露，其余注册后等 tool search 发现**，减少 prompt 里的工具数量。
- 工具定义放在共享的 `codex-tools` crate，不在 core 里，协议字段可以跨层复用。
- 工具输出走统一的截断策略（`codex-utils-output-truncation`），防止一次 `ls` 撑爆上下文。
- 审批在 `tools/approvals.rs` 集中处理：有 `ApprovalCacheKey`、审批来源、决议缓存；`execpolicy` 用 Starlark 写前缀规则，规则可以带 `match` / `not_match` 样例，加载时当单元测试验证。
- `apply-patch` 是一个专门设计的补丁格式：语法解析、流式解析、模糊定位（`seek_sequence`），大约 5.6k 行测试；不是让模型整文件重写。
- [`unified_exec`](../codex-rs/core/src/unified_exec) 支持长生命周期的 shell 进程会话（PTY、`write_stdin`），而不是每次 `exec` 都新起进程。

### 可借鉴

- 工具 = schema + 参数校验 + 权限 + 执行 + 结果归一化 + 截断 + 遥测 + 生命周期 hooks。
- 区分「工具存在」和「本轮暴露给模型」。工具多了以后，deferred + tool search 很有用。
- 输出长度要有统一预算，不能让单个工具结果无限膨胀。
- 权限判断要看结构化 token（命令名 + 参数），不是字符串匹配；规则要有可执行的样例。
- 错误也要作为可读的工具输出返回给模型。

---

## 5. 上下文、指令与提示词工程

- [`core/src/agents_md.rs`](../codex-rs/core/src/agents_md.rs)：从 cwd 向上找到项目根（默认 `.git` 标记），把根到 cwd 的 `AGENTS.md` 依次拼起来；支持 `AGENTS.override.md`；总大小受 `project_doc_max_bytes` 限制；untrusted 项目直接跳过；缓存。
- 提示词是**受版本管理的模板文件**：[`codex-rs/prompts/templates/`](../codex-rs/prompts/templates) 下按用途分（permissions / compact / review / guardian / realtime），core 还有按模型区分的 base prompt。
- 运行时用类型化的片段（`base_instructions`、permission instructions、skills、environment context……）组装 prompt，而不是拼巨型字符串。
- [`codex-rs/skills/`](../codex-rs/skills)：从 `SKILL.md` 读取 metadata（name / description / policy / dependencies），可以控制是否允许隐式调用；加载错误会被收集而不是直接崩。
- `memories/` 单独成 crate（read / write / consolidation），不和主对话混在一起。
- 指令有层级：全局指令 → 项目指令 → 当前目录；同时有 token / 字节预算（thread instructions 估计上限 10k tokens）。

### 可借鉴

- 指令要有层级、作用域、覆盖机制、预算和 trust 模型。
- 系统提示放文件里、有版本、有测试；运行时只负责组装。
- Skill / 记忆这类「可按需加载的知识」与主 prompt 分离，按名称 / 描述发现，按需注入。

---

## 6. 权限与安全

### Codex 的做法

- 两条正交的轴：
  - `SandboxPolicy`：`danger-full-access` / `read-only` / `workspace-write { writable_roots, network_access, ... }` / `external-sandbox`
  - `AskForApproval`：`untrusted` / `on-request` / `granular` / `never`
- 操作系统级强制在 [`codex-rs/sandboxing/`](../codex-rs/sandboxing)：macOS 用 Seatbelt（`.sbpl` 策略文件）、Linux 用 Landlock / bwrap、Windows 有 sandbox service；[`network-proxy`](../codex-rs/network-proxy) 单独控制网络出口。
- [`execpolicy`](../codex-rs/execpolicy/README.md) 是 Starlark 写的策略语言：

  ```starlark
  prefix_rule(
      pattern = ["cmd", ["alt1", "alt2"]],
      decision = "prompt",          # allow | prompt | forbidden
      justification = "why",
      match = [["cmd", "alt1"]],    # 加载时校验的样例
      not_match = [["cmd", "oops"]],
  )
  ```

  还有 `host_executable(name=..., paths=[...])` 约束绝对路径解析。
- `core/src/guardian/` 是一个自动 reviewer（另一个 LLM 会话）评估高风险工具调用。
- 审批请求通过协议发给客户端（`item/commandExecution/requestApproval`），决定会缓存。

### 可借鉴

- 把「能力限制（sandbox）」和「人工同意（approval）」分开设计。
- 权限在真正的执行边界上强制（OS 级），不能只靠 prompt 约束。
- 策略可配置、可版本化、带样例测试；默认拒绝；网络是独立开关。
- 审批缓存按动作 key 存，避免同样问题反复问。

---

## 7. 协议与客户端边界

- [`app-server-protocol`](../codex-rs/app-server-protocol) 定义了 `ClientRequest` / `ServerNotification` / `ServerRequest` 等类型化的 JSON-RPC 消息：`thread/start`、`turn/start`、`item/completed`、审批请求……
- 这些类型同时 derive 了 `Serialize`、`Deserialize`、`JsonSchema`、`TS`（ts-rs），给 TypeScript / Python SDK 生成类型——**单一事实来源**。
- [`app-server`](../codex-rs/app-server) 是协议服务端（比较厚，有线程管理、配置管理、插件、账号等）；[`app-server-client`](../codex-rs/app-server-client) 提供 in-process 与 remote 两种实现；transport 支持 stdio、Unix socket、WebSocket。
- TUI 和 exec 默认走 in-process app-server；TUI 的 `Cargo.toml` 没有 `codex-core` 依赖。
- 断线重连：`thread/resume` 后会把未完成的 item 以 `item/started` 补发给客户端（README 有描述），这是「事件流可以重放」的思路。
- SDK 是另一条边界：spawn `codex exec`，读 stdout 的 JSONL（[`exec/src/event_processor_with_jsonl_output.rs`](../codex-rs/exec/src/event_processor_with_jsonl_output.rs)）。

### 可借鉴

- 把 agent 引擎做成一个有类型契约的服务；所有 UI 都只是客户端。
- in-process 和远程共用同一套消息类型，测试也可以直接测协议。
- 协议类型只写一份，客户端类型靠代码生成。
- 从第一天就考虑 resume / replay / 重连。

---

## 8. 持久化与恢复

- [`rollout`](../codex-rs/rollout)：每个会话的 JSONL 会话日志，支持压缩、列表、搜索、回填；recorder 用 `pending_items` 队列，**append 成功才从队列弹出**，失败了能重试。
- [`thread-store`](../codex-rs/thread-store)：存储无关的线程持久化接口；`ThreadId` 是唯一的持久句柄，下面是 local 实现。
- [`state`](../codex-rs/state)：SQLite 存 rollout 的元数据镜像，有迁移、busy retry、NFS 处理。**它是派生索引，不是事实来源**。
- 迁移脚本（`migrate_rollouts`）——升级不是一次性事件。
- `thread/list` / `resume` / `fork` / `archive` 在 app-server 层暴露。

### 可借鉴

- append-only 的事件日志为事实来源，数据库索引为查询服务；两份存储各有明确职责。
- 用接口隔离存储实现；稳定 ID 从第一天就定好。
- 写入队列要「成功后才出队」；升级要有迁移路径。

---

## 9. 扩展机制

- **MCP**：[`codex-mcp`](../codex-rs/codex-mcp) + [`rmcp-client`](../codex-rs/rmcp-client) 接外部工具/资源；不把每个工具写死进 core。
- **Hooks**：[`codex-rs/hooks/`](../codex-rs/hooks) 有 `SessionStart`、`UserPromptSubmit`、`PreToolUse`、`PostToolUse` 等生命周期事件；PreToolUse 可以拦截，PostToolUse 可以追加 context。
- **Plugins**：`plugin*` 系列 crate，有 manifest、materialization、archive verification、host 进程。
- **Skills**：见 §5。
- **多 agent**：[`core/src/agent/`](../codex-rs/core/src/agent) 有 role、深度限制、状态、通信；子 agent 就是一个普通 thread；[`collaboration-mode-templates`](../codex-rs/collaboration-mode-templates) 管 plan / default 模式。
- **Extensions**：[`ext/`](../codex-rs/ext) 下 17 个 crate（web-search、image-generation、goals、guardian-v2/v3、memories……），接在 extension API 上。

### 可借鉴

- 扩展点要显式、有事件名、有权限边界。
- 外部工具走标准协议（MCP），别都塞进主循环。
- 子 agent 复用同一套 agent 抽象，只是多一个 role / depth 限制。
- hooks 既能拦截（Pre）也能补充（Post），是很好的审计点。

---

## 10. 配置、能力与特性开关

- [`config/src/loader/README.md`](../codex-rs/config/src/loader/README.md)：配置分层（MDM / managed / CLI session flags / project `.codex/config.toml` / user / enterprise / system），并给出**每个 key 的来源**（origins）和每层的**版本指纹**（乐观并发 / 冲突检测）。
- 项目配置受 trust 控制；untrusted 项目的指令和配置会被忽略。
- [`codex-rs/features/`](../codex-rs/features) 用一个类型化的 `Feature` 枚举集中管理 feature flag，而不是到处读环境变量。
- 模型能力（上下文窗口、verbosity、service tier、是否支持某些工具）是数据，不是代码分支。

### 可借鉴

- 分层 + provenance（这个值来自哪层）+ 版本指纹；能解释「为什么生效的是这个值」。
- feature flag 用枚举集中管理；企业 / 策略层可以覆盖用户设置。
- 模型能力元数据和代码分离，方便接新模型。

---

## 11. 工程化与测试

- [`core/src/lib.rs`](../codex-rs/core/src/lib.rs) 开头：

  ```rust
  #![deny(clippy::print_stdout, clippy::print_stderr)]
  ```

  库代码禁止直接打印，所有用户输出走事件 / tracing。
- [`arg0`](../codex-rs/arg0/src/lib.rs)：一个二进制按 `argv[0]` 分派多个辅助模式（`apply_patch`、sandbox helper……），安装时不用散落很多可执行文件。
- 测试：`insta` 快照、`wiremock`；大量 `*_tests.rs` 和 `tests/` 集成套件；测试名很长、描述行为（例如 `retry_delay_distinguishes_server_advice_backoff_and_terminal_errors`）。
- 很多小 crate（`utils/*` 31 个、`ext/*` 17 个），边界清晰。
- 用 `justfile` 统一 `cargo run` / `cargo test` / `cargo clippy` 等入口。
- 协议类型 derive `TS` / `JsonSchema` 供 SDK 代码生成。

### 可借鉴

- 用 lint 强制执行架构规则（例如库代码不能打印）。
- 策略表、SSE 解析、审批决策都用表驱动 / 快照测试。
- 失败路径的测试要多于成功路径。
- 学它的边界划分，不学它的巨型文件（`session/mod.rs` 约 7.2k 行、`session/tests.rs` 约 13.7k 行）。

---

## 12. 落地路线（按投入产出）

### P0：任何生产 agent 都该有

- [ ] 类型化错误 + 集中式重试策略表（预算、退避、`Retry-After`、不可重试白名单）
- [ ] 流式响应的语义事件层 + 明确的完成条件；断流在 completed 前 = 可重试错误
- [ ] 区分 idle timeout 与总超时；消费方取消时停止读取
- [ ] 请求是历史的投影，不污染持久化历史
- [ ] 每次响应记账 token；发送前检查预算；超限走压缩
- [ ] 工具执行前的统一权限闸门，默认拒绝

### P1：明显提升质量与可维护性

- [ ] 显式 turn 状态机 + `CancellationToken` + 输入队列 / steer
- [ ] 工具全生命周期：schema、校验、截断、错误格式化、遥测
- [ ] 指令分层（global → project → cwd）+ 预算 + trust
- [ ] 配置分层（带来源）+ 类型化 feature flags + 模型能力元数据
- [ ] append-only 会话日志 + 可回放的 resume

### P2：规模化后再做

- [ ] app-server 式的协议边界 + 客户端类型生成
- [ ] MCP / hooks / plugins 扩展体系
- [ ] WebSocket 连接复用 + `previous_response_id` 增量请求
- [ ] 多 agent、guardian 自动审查、完整 OTEL 指标体系

---

## 13. 不要照搬的

- OpenAI 产品特有：ChatGPT 账号体系、cyber policy、guardian、safety buffering、额度 / 计费、`responses_lite`。
- WebSocket prewarm、sticky routing 等延迟优化（除非你确实有压力）。
- Codex 里的大文件 / 超长 session 模块；学它的边界、协议和错误分类，不学它的代码组织规模。
- 不要因为「Codex 有 177 个 crate」就照搬拆 crate；先有清晰边界，再按需拆分。

---

## 附：值得先读的入口

| 想看什么 | 去哪 |
|---|---|
| 一次模型请求怎么构造 | [`core/src/client.rs`](../codex-rs/core/src/client.rs)、[`core/src/client_common.rs`](../codex-rs/core/src/client_common.rs) |
| 请求体 / 响应事件类型 | [`codex-api/src/common.rs`](../codex-rs/codex-api/src/common.rs) |
| SSE 解析与终止语义 | [`codex-api/src/sse/responses.rs`](../codex-rs/codex-api/src/sse/responses.rs) |
| 错误分类与重试 | [`protocol/src/error.rs`](../codex-rs/protocol/src/error.rs)、[`core/src/responses_retry.rs`](../codex-rs/core/src/responses_retry.rs) |
| token 预算 / 压缩 | [`core/src/session/context_window.rs`](../codex-rs/core/src/session/context_window.rs)、[`core/src/compact.rs`](../codex-rs/core/src/compact.rs) |
| turn 循环 | [`core/src/session/turn.rs`](../codex-rs/core/src/session/turn.rs) |
| 工具调度 | [`core/src/tools/`](../codex-rs/core/src/tools) |
| 沙箱与审批 | [`codex-rs/sandboxing/`](../codex-rs/sandboxing)、[`codex-rs/execpolicy/README.md`](../codex-rs/execpolicy/README.md) |
| 协议边界 | [`codex-rs/app-server-protocol/`](../codex-rs/app-server-protocol) |
| 持久化 | [`codex-rs/rollout/`](../codex-rs/rollout)、[`codex-rs/thread-store/`](../codex-rs/thread-store) |
| 指令 / prompt | [`core/src/agents_md.rs`](../codex-rs/core/src/agents_md.rs)、[`codex-rs/prompts/templates/`](../codex-rs/prompts/templates) |
| 配置分层 | [`codex-rs/config/src/loader/README.md`](../codex-rs/config/src/loader/README.md) |

> 本文件是本地学习笔记，不属于上游仓库。
