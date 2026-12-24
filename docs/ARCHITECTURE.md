# NoesisAtlas 架构

> 状态：Draft v0.2 · 2026-12-23
> v0.2 变更：core 从 Rust 改为 TypeScript；桌面用 Electron，移动端用 Capacitor（[ADR-0005](./adr/0005-typescript-core.md)）。
> 本文记录的是设计决策，不是代码现状（当前仓库只有 README）。
> 相关：[Nexus 复用清单](./NEXUS-REUSE.md) · [ADR](./adr/)

## 1. 一句话

**NoesisAtlas 是一个 file-first 的学习 agent：任意一个 notes 文件夹就是工作区；agent 通过提问、追问、出题和记录证据，帮学习者从「以为知道」走到「验证知道」；Markdown 编辑器只是这个工作区的一个 UI 模块。**

v1 的主界面是 Chat，不是编辑器。

### v1 的目标

- 单用户、多设备；所有数据都在用户自己的 vault 里。
- Chat-first 的学习会话：读 vault 上下文，追问 / 讲解 / 出题 / 结束。
- 只有一份 canonical 的 evidence 流；掌握度、到期复习等全部由它派生。
- 对笔记和知识点的**所有修改都走「提议 → 用户确认」**；evidence 由 core 校验后自动入库。
- 一个纯 TypeScript 的 core，被桌面 UI、移动端 UI、MCP 外部 harness 复用。
- 先在桌面跑通；移动端用同一个 core（Capacitor 的 WebView）。

### v1 不做

- 多租户、账号系统、课堂协作。
- 云端托管、自建同步服务。
- 编辑器的全功能移植（v1 只需要从 Chat 打开笔记的只读视图）。
- 动态第三方插件市场。
- 多 agent 编排、shell、代码执行、sandbox。
- 任何模型训练。

## 2. 决策摘要

| 主题 | 决定 | 原因 / 备注 |
|---|---|---|
| core 语言 | **纯 TypeScript（npm workspace）** | 复用 Nexus；单语言；一台机器上能跑通所有端 |
| 桌面 | **Electron**（复用 Nexus 的 main / preload / renderer） | 不用重写桌面壳；Node 的文件能力现成 |
| 移动端 | **Capacitor**（共享 React / TipTap Web UI） | 几乎直接复用 Nexus UI；app 私有 vault |
| v1 入口 | **Chat 对话导师** | 先把学习会话跑通，编辑器后补 |
| 模型 | **OpenAI Responses API 先行** | 内部 `ModelProvider` 接口，后续再加别的 |
| 存储 | **本地文件夹 vault 先行**；git / Google Drive 以后做 | `Vault` 和 `SyncBackend` 是两个接口 |
| 写入 | 笔记、知识点：**提议 → 用户确认 → 应用**；evidence：**校验后自动入库** | agent 没有直接写文件的工具 |
| 学习状态 | **新 schema**；evidence 是唯一事实，mastery 派生 | 复用 notes 格式与教学 skill，不带旧状态包袱 |
| 验证 | **外部 harness（Claude Code / Codex）+ 自写薄 loop** | 同一套工具与协议，两条运行时 |
| 用户 | 单用户、多设备 | `users/me/` 就够 |
| 编辑器 | 复用 Nexus 的 UI，作为 UI 层的一个模块 | 见 [NEXUS-REUSE.md](./NEXUS-REUSE.md) |
| 插件 | v1 只做编译期 UI 模块 + TS tool registry + skills | 不做 VS Code 式动态插件 |

> 之前考虑过的 Rust core + UniFFI + Tauri 方案已在 ADR-0005 中被取代；ADR-0002 保留作历史记录。

## 3. 系统形状

```text
React + TipTap 共享 Web UI
  ├─ Electron renderer（桌面）
  └─ Capacitor WebView（iOS / Android）
        │  window.noesis（typed client）+ 事件
        ▼
  packages/core（TypeScript，纯逻辑）
    agent loop · tools · proposals · evidence · session
    ports: Vault · ModelProvider · Clock/Id · Secrets
       │                        │
  Vault adapters           OpenAI Responses API（SSE）
  （Electron main 的 Node fs /        │
    Capacitor Filesystem / Memory）   │
       │
  SyncBackend（后做）：Git / Google Drive / iCloud
```

另外两个接口面，和 UI 调的是同一组应用服务：

- `packages/mcp`：MCP server，让 Claude Code / Codex 等外部 harness 使用同一套工具与学习状态。
- `packages/cli`（可选）：调试 core、跑 fixture。

**任何一个接口面都不包含业务逻辑**，只负责传输与类型转换。

## 4. 仓库布局（提议）

```text
NoesisAtlas/
├─ package.json          # npm workspaces：packages/*、ui、apps/*
├─ tsconfig.base.json
├─ justfile              # 跨包任务入口
├─ packages/
│  ├─ core/              # 纯领域：entities、evidence、mastery、session、agent loop、tools、proposals
│  ├─ vault/             # Vault 接口 + MemoryVault + Node 的 LocalVault
│  ├─ llm/               # ModelProvider：OpenAI Responses API、SSE 解析
│  ├─ mcp/               # MCP server（外部 harness 验证 / 集成）
│  └─ cli/               # core 的调试入口（可选，tsx）
├─ ui/                   # 从 Nexus renderer 选取、裁剪来的 React UI
│  ├─ shell/             # 三栏布局、tabs、outline、panel registry
│  ├─ editor/            # TipTap 编辑器模块
│  └─ chat/              # Chat 视图（v1）
├─ apps/
│  ├─ desktop/           # Electron shell（复用 Nexus 的 main / preload）
│  └─ mobile/            # Capacitor shell
├─ skills/               # 教学 skill（Markdown），自己的 loop 与外部 harness 共用
├─ docs/
│  ├─ ARCHITECTURE.md
│  ├─ NEXUS-REUSE.md
│  └─ adr/
├─ fixtures/             # 测试用 vault
└─ ...
```

包名暂定；是否一开始就拆 `vault` / `llm` / `mcp` 可再定，但 `core` 一定是独立的、不可依赖平台的包。

## 5. 分层与依赖方向

### 5.1 Core（`packages/core`）

负责，而且只负责：

- 领域模型：Topic、Point、Evidence、Session、Proposal。
- 派生计算：mastery、weak points、due / review queue（纯函数）。
- 会话：Session / Turn / Step；事件。
- Agent loop：组装 context → 调 model → 执行 tool → 回填 → 再采样 → 结束。
- Tool registry 与工具定义。
- Prompt / skill 模板的组装与预算。
- Proposal 的语义（创建、确认、拒绝、应用）。
- `ModelProvider`、`Vault`、`Clock` 等 port 的 **TypeScript interface 定义**。

不负责：文件系统、HTTP / SSE 连接、UI、平台 API、密钥存储。

约束：

- 不 import `node:*`、`electron`、`@capacitor/*`、React、DOM 全局。
- 依赖里不出现网络库 / 文件系统库；用 eslint 的 `no-restricted-imports` + CI 的依赖检查（dependency-cruiser 之类）保证。
- 时间、ID 生成都从 port 注入，测试里可控制。
- 对外事件 / 实体是 JSON 可序列化的类型；边界上的运行时数据用 schema（zod）校验。

### 5.2 Ports

| Port | 职责 | v1 实现 | 备注 |
|---|---|---|---|
| `Vault` | 本地工作副本的读写（详见 §6） | `MemoryVault`（测试）、`NodeLocalVault`（Electron main）、`CapacitorVault`（手机 app 私有目录） | 所有 IO 走它 |
| `ModelProvider` | 一次请求的流式事件 | OpenAI Responses API | 内部语义事件，不泄漏 provider 细节 |
| `Clock` / `IdGenerator` | 时间与 id | 系统实现；测试可注入 | 让 mastery 的派生可复现 |
| `SecretStore` | API key / OAuth token | Electron safeStorage / Capacitor 的 secure storage 插件 | 不进 vault |
| `Notifier`（以后） | 到期提醒 | 平台通知 | 不是 v1 |
| `SyncBackend`（以后） | git / Drive 同步 | 先不实现 | 与 `Vault` 分开，见 §6 |

### 5.3 UI shell

- 只有一份 React + TipTap Web UI 代码：桌面上跑在 Electron renderer 里，移动端跑在 Capacitor 的 WKWebView / Android WebView 里。
- UI 通过一个 `window.noesis` 的 typed client 调 core（Electron 里由 preload + IPC 实现；Capacitor 里由 plugins 实现）；另有一条事件通道接 core 的事件（文本增量、工具事件、proposal）。
- UI 不持有领域状态；它是 core 事件流的投影。
- 布局沿用 Nexus 的三栏骨架：Sidebar / Main / Right rail + tabs + outline + panel registry。
- Editor 是一个模块，不进入 core。见 §10。

### 5.4 接口面

| 面 | 调用方 | 用法 |
|---|---|---|
| `window.noesis` + 事件 | 自己的 UI | Electron preload / IPC；Capacitor 插件 |
| MCP（`packages/mcp`） | Claude Code / Codex 等 | 暴露同一套工具（read / propose / record），JSON-RPC over stdio / localhost |
| CLI（`packages/cli`） | 调试 / fixture | 读 vault、起一次会话、看 state |
| TypeScript SDK（以后） | 其他 Node / Web 程序 | 直接 import `packages/core` |

> 没有 UniFFI，没有 FFI，没有 Rust 的 Cargo workspace。

## 6. Vault 与 Sync：两个接口

**Git 和 Google Drive 不是文件系统。** 它们有 pull/push、冲突、revision、OAuth、延迟。因此 v0.2 把两件事分开：

### 6.1 `Vault`（core 只看到它）

```ts
export interface Vault {
  capabilities(): VaultCapabilities // atomicWrite、watch、caseSensitive…
  list(dir: RelPath): Promise<Entry[]>
  stat(path: RelPath): Promise<FileMeta> // 含 revision
  read(path: RelPath): Promise<Uint8Array>
  write(path: RelPath, bytes: Uint8Array,
        ifRevision?: Revision): Promise<Revision>
  rename(from: RelPath, to: RelPath): Promise<void>
  delete(path: RelPath): Promise<void>
}

export interface SyncBackend {
  status(): Promise<SyncStatus>
  pull(): Promise<SyncReport>
  push(): Promise<SyncReport>
}
```

- `Revision` 是内容 hash。写入带 `ifRevision`，像 compare-and-set，防丢更新。
- 桌面：Electron main 里用 Node `fs` 实现的 `NodeLocalVault`（沿用 Nexus 的原子写、content hash 检测、history 行为）。
- 移动端：Capacitor Filesystem 插件的 app 私有目录；导入 / 导出走系统文件选择器。
- 测试：`MemoryVault`（纯内存）。
- 所有路径都相对 vault 根；拒绝 `..`、绝对路径、越界符号链接。
- `SyncBackend`：git / Google Drive / iCloud 各是一个适配器，把远端同步到本地 vault；core 不调用它。冲突显式报告，不静默合并。
- 移动端导入 / 导出属于这一层。

## 7. 数据模型

### 7.1 Vault 布局（v0.1 草案）

```text
<vault>/
├─ ...                                # 普通 notes：Markdown + YAML frontmatter（沿用 Nexus 格式）
└─ .noesis/
   ├─ schema_version
   ├─ topics/<topic-id>.json
   ├─ points/<point-id>.json
   └─ users/me/
      ├─ profile.json
      ├─ devices/<device-id>/evidence.jsonl     # append-only facts
      └─ sessions/<session-id>.jsonl            # 会话事件 / 提案记录
```

原则：

- **只有 append-only 的 evidence（以及 session 日志）是事实。**
- **mastery / due / weak points 不落盘**，每次从 evidence 重算；如果做缓存，它是可丢弃的，不进 git。
- 记录带 `schema_version`，迁移是代码里静态的 N → N+1 链。
- 同一个事实（evidence）只有一个 schema、一个计算入口；不能再有「learner 掌握度」和「study cell」两套说法。

### 7.2 实体（示意）

| 实体 | 关键字段 | 说明 |
|---|---|---|
| Topic | id, title, description | 一个可以聊开的主题 |
| Point | id, title, statement, topicIds, aliases, prerequisites, sourceRefs | 可评估的知识点；`sourceRefs` 指回笔记位置 |
| Evidence | id, pointId, at, source, outcome, hintLevel, bloom?, misconception?, sessionId? | 一次「表现」的事实；模型只报告看到了什么，不写分数 |
| Session | id, startedAt, topicIds, events | 一次学习会话；`events` 是可回放日志 |
| Proposal | id, kind, baseRevision, preview, payload, status | 待用户确认的修改 |

`Evidence.outcome` 的具体枚举、0–5 的 score 还是分类，mastery 用移动平均还是别的公式，都是 v0.1 之后要定的纯函数问题；写在一个模块里，可单测、可替换。

### 7.3 多设备的合并

- **Evidence 按设备分文件**：`devices/<device-id>/evidence.jsonl`。同步 = 文件合并；不会出现「同一行被两端改写」。
- 合并后按 event id 去重，再重新计算 mastery / due。派生结果不参与合并。
- 笔记是普通 Markdown，冲突交给 git（或同步层报告）。
- 点（Point）按 id 分文件，减少 json 冲突。
- 这一套从第一天就这么写，之后接 git / Drive 时不用改 schema。

## 8. Agent loop 与工具

### 8.1 一次会话

```text
用户消息
  → 组装 context：教学 skill + 学习状态摘要 + 相关笔记 / 当前选区 + 检索
  → ModelProvider.stream(request)                       （SSE，语义事件）
  → 模型返回 tool calls（只读 / 记录 evidence）+ 最终文本 + proposals
  → core 校验 evidence，通过就直接追加
  → 用户确认 proposal
  → core 应用：写笔记 / 写 point
  → UI 用 CoreEvent 重绘
```

事件 (示意)：`TurnStarted`、`TextDelta`、`ToolCallStarted`、`ToolCallFinished`、`ProposalCreated`、`TurnCompleted`、`Error`。全部是 JSON 可序列化的 discriminated union；Electron IPC、Capacitor、MCP 共用。

### 8.2 v1 工具（草稿，名字未定）

- 只读：`search_notes`、`read_note`、`get_learning_context`（给 `pointId` 时读一个主题；不给时列出全部主题里待复习、薄弱和有误解的，所以不再需要 `list_due`）。
- 提议：`propose_note_edit`（带 diff / baseRevision）、`propose_point`、`propose_questions`。
- 记录：`record_evidence`（core 校验后直接追加，不需要确认）。

**模型没有 `write_note` / `edit_note` 这类直接写工具。** 对外部 harness 也一样：它只能用 `packages/mcp` 暴露的 read / propose / record 工具，不拿它的文件写工具直接改真实 vault（验证时用 scratch vault 例外）。

### 8.3 Proposals

```text
Proposal { id, kind, baseRevision, preview, payload, status }
status: pending | accepted | rejected | superseded
```

- 接受时用 `baseRevision` 做 precondition；如果文件已变，拒绝并要求重新提议。
- 会话 transcript 自动记，不算「知识状态写入」；对笔记 / 知识点的修改都走 proposal；evidence 自动入库，只追加、不修改（见 ADR-0003）。
- 这是 Nexus 里做对的事，保留。

### 8.4 薄 loop 与外部 harness

- **并行验证**：同一个 skill、同一套 core 工具，既给自写 loop 用，也通过 `packages/mcp` 给 Claude Code / Codex 用。这样可以比较「外部 harness vs 自己的 loop」。
- 先做 mock provider（脚本化响应）把 loop、工具、proposal、证据写入测通，再接真的 Responses API。
- 从 Codex 借鉴的是**机制**，不是代码：语义化 SSE 事件、错误分类与重试策略、idle timeout 与取消、token 记账 / 上下文压缩、审批语义。
- v1 loop 不需要 shell、sandbox、apply_patch、多 agent。

## 9. 模型接入

- 内部 `ModelRequest` / `ModelEvent` 是 provider 无关的；`packages/llm` 里一个 `ResponsesApiProvider` 先实现 OpenAI Responses API（`POST /responses`，SSE，语义事件）。
- 工具以同一份 tool schema 给模型；assistant text / tool call / tool result 都进入同一份会话历史。
- API key 来自 `SecretStore`，不写进 vault；以后也可以支持 OAuth。
- 第一个 provider 之外的不做；`ModelProvider` interface 是边界。
- token usage 从 `Completed` 事件记账；上下文预算 / 压缩在 core 里做（可先简单截断，后补 compaction）。
- SSE 在 Electron renderer / WebView 里用 `fetch` 流式读取；如果移动 WebView 的表现不可靠，先做最小验证再定（见 §11）。

## 10. 编辑器与 UI 模块

- **编辑器是 UI 层的模块，不是 core 的一部分。** 它通过一个 `DocumentClient`（read / save / rename / watch / revision）访问 vault；agent 的笔记工具也走同一个服务。两个写入者共享 revision 与冲突检测。
- v1 只要**只读 Markdown 视图**（从 Chat 点开笔记）；完整编辑是下一个里程碑。
- UI 模块：`ModuleDefinition { id, title, icon, screens, panels, commands, View }`，编译期注册。参考 Nexus 的 [plugins/types.ts](../../MyMarkdownEditor/apps/desktop/src/renderer/src/plugins/types.ts) 的 `PluginDefinition` / `PluginHostApi` 形状，但不复制它。
- v1 不实现 VS Code 式动态插件系统（manifest / activation / extension host / 权限 / 市场）。先有贡献点与稳定的内部 API；以后确实需要时再加。
- 可复用的 Nexus 代码见 [NEXUS-REUSE.md](./NEXUS-REUSE.md)。

## 11. 跨平台

- **桌面**：继续用 Electron。`apps/desktop` 复用 Nexus 的 main / preload / renderer；Electron main 里保留 Node 的文件、watcher、history 能力（作为 `NodeLocalVault`）。
- **移动**：Capacitor 包住同一份 React + TipTap Web UI；iOS 是 WKWebView，Android 是系统 WebView。Capacitor 插件提供 Filesystem、Preferences、Share、Keyboard 等能力；secure storage 用插件或自定义。
- **共享**：core、ui、skills 都是 TypeScript；core 不依赖 Node / DOM / Electron / Capacitor，所以同一份代码能在 WebView 的 JS 引擎（JavaScriptCore / Chromium）里跑。
- **移动端风险**（要用最小 demo 先验证）：
  - TipTap / ProseMirror 在移动 WebView 的中文 IME、选区、软键盘、长按菜单；
  - 流式 `fetch` / SSE 的可靠性；
  - Capacitor Filesystem 的原子写 / rename / watch 能力——不满足就用自定义插件或降低承诺，放进 `Vault` 适配器。
  - 移动 OS 会挂起后台：不要依赖长时间后台运行的 agent。
- **如果移动端成为主战场**、WebView 的体验不达标，再考虑 Expo / React Native（要重写 UI），或把 core 的一份重新用 Rust 写（保持同一套 contract）。这是后话，不是 v1。
- 移动端 vault：app 私有目录；导入 / 导出用系统文件选择器。

## 12. 安全与隐私

- 单用户本地优先；v1 没有遥测，不发数据出去（只有模型请求）。
- 模型能看到什么由 context 组装决定：默认只发相关笔记片段，不整库发送。
- agent 不能直接写文件；proposal 展示 diff，用户确认后才 apply；`baseRevision` 防止覆盖并发修改。
- API key / token 只进 OS 的 secret store，不进 vault，不进日志。
- MCP server（以后）沿用 Nexus 的经验：只监听 127.0.0.1、每请求 bearer token、拒绝带 `Origin` 头的请求。工具默认只读，写操作只能生成 proposal，或经 core 校验后追加 evidence。
- 所有路径访问相对 vault 根并做规范化；拒绝 `..` / 越界符号链接。
- 渲染模型输出 / Markdown 时做 sanitization（WebView 的 XSS 风险高于原生的纯文本渲染）。

## 13. 里程碑

| 里程碑 | 交付 | 完成标准 |
|---|---|---|
| M0 | 本文档 + ADR + evidence schema 草案 | 决策可被引用；有明确 v1 边界 |
| M1 | `packages/core` 骨架 + `Vault` interface + `MemoryVault` + mastery 纯函数 | vitest 全绿；core 无平台 import |
| M2 | Session / Turn / 事件；tool registry；proposal 语义；mock provider 的 loop | 脚本化模型能跑通一轮「提问 → 作答 → 校验 → evidence 入库」 |
| M3 | Electron 桌面 shell + Chat UI + `NodeLocalVault` + 只读笔记视图 | 能打开一个 notes 文件夹并对话 |
| M4 | OpenAI Responses API（SSE）+ 重试 / 超时 / 取消 | 真实模型可完成一轮会话，产出 proposal |
| M5 | `packages/mcp` + `skills/`（沿用 nexus-learn 的思路） | Claude Code 用同一套工具完成一次学习会话，写入同一份 evidence |
| M6 | Editor 模块（完整）、Git SyncBackend、Capacitor 移动端 shell | 可多设备同步；编辑器和 agent 共用一份 vault |

M0 之后不一定严格按顺序；M5 可以在 M4 之前（外部 harness 恰好是验证协议的最快方式）。

**v1 的完成定义**：打开任意 notes 文件夹，就一个主题聊完一轮；它读到了相关笔记，问了问题，过程中 evidence 自动入库，结尾给出可审阅的 note-edit proposals，接受后写入 vault；下次打开还能看到薄弱点与到期复习。除模型调用外全部离线。

## 14. 还没定的事

- 复习间隔要不要逐次拉长（现在固定 14 天，见 ADR-0006）。
- 编辑器 v1 是否只读（本稿建议是）。
- API key 的具体存储策略与首次配置流程。
- 第一个 SyncBackend 是 git 还是 Google Drive。
- 外部 harness 接入时的认证与权限细节。
- 笔记中的知识点是独立文件、frontmatter，还是「从标题推导」——需要在 schema 里定。
- 何时引入记忆 / 每日整理（Nexus 有，但 v1 可以没有）。
- 是否真的拆出 `packages/vault` / `packages/llm` / `packages/mcp` 三个包，还是先都放 `packages/core` 的子目录。

## 15. 文档

- [Nexus 复用清单](./NEXUS-REUSE.md)
- [ADR-0001：Vault 与 SyncBackend 分开](./adr/0001-vault-and-sync.md)
- [ADR-0002（superseded）：Rust core、Tauri UI 与 UniFFI 的边界](./adr/0002-core-and-platform-boundary.md)
- [ADR-0003：Evidence 是唯一事实，mastery 派生；evidence 自动入库，其他写入走 proposal](./adr/0003-evidence-and-proposals.md)
- [ADR-0004：自写薄 loop，同时用外部 harness 验证](./adr/0004-thin-loop-and-external-harness.md)
- [ADR-0005：改用 TypeScript core、Electron 桌面与 Capacitor 移动壳](./adr/0005-typescript-core.md)
- [ADR-0006：知识点是主题，每一层按 4 个条件判断掌握](./adr/0006-mastery-rules.md)
