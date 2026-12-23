# ADR-0005：改用 TypeScript core、Electron 桌面与 Capacitor 移动壳

状态：Accepted · 2026-12-23
取代：ADR-0002 的 Rust core / Tauri / UniFFI 选择

## 背景

ADR-0002 最初选择了 Rust core + UniFFI + Tauri v2，理由是「一个 core 复用到桌面和移动端」，同时也想借项目学习 Rust。

后来重新权衡：

- 这个 agent 本质是 I/O-bound：等模型、解析流、读写几个 Markdown / JSON 文件。性能不是选 Rust 的理由。
- 要复用 Nexus 的 UI（React / TipTap / store 约 2 万行），而它必须跑在 DOM 里——这部分注定是 TypeScript。
- 单人项目里同时学 Rust + async + UniFFI + Tauri mobile 是三种新东西叠加，风险高、反馈慢。
- Claude Code 用 TypeScript 也做成了成熟的 coding agent；Codex 用 Rust 是另一种合理选择，不是标准答案。
- 用 TypeScript，core、UI、桌面、移动端是同一种语言，一条工具链可跑通。

## 决定

- **core 用纯 TypeScript**，放在 npm workspace 的 `packages/core`（`vault` / `llm` / `mcp` 也是 TS 包）。
- **桌面继续用 Electron**，复用 Nexus 的 main / preload / renderer；Node 的文件能力作为 `NodeLocalVault`。
- **移动端用 Capacitor**，包住同一份 React / TipTap Web UI；vault 用 Capacitor Filesystem 的 app 私有目录。
- **不引入 Rust、UniFFI、Tauri**。Codex 只作为设计参考（SSE 语义事件、重试、取消、上下文预算）。
- 边界不靠编译器，而靠：tsconfig 的 `lib`、eslint `no-restricted-imports`、dependency-cruiser、zod schema 和测试。

不变的部分：Vault / SyncBackend 两个接口、evidence 是唯一事实、mastery 派生、proposal → 用户确认、自写薄 loop + 外部 harness 验证。

## 后果

- 直接复用 Nexus：UI、TipTap、Electron main、fixtures 基本都能带过来；迭代快。
- 只有一种语言、一个包管理器（npm workspaces）；不用维护 Rust/TS 双栈与 FFI。
- 放弃了 Rust 的原生二进制、内存安全与单核嵌入原生 GUI 的好处；也没了用 Rust 学习的路径。
- 移动端跑在 WebView 里：IME、选区、软键盘、流式 SSE 要先做小验证；体验不如原生。
- core 的纯度靠 lint / 约束，而不是编译器。CI 必须真的跑这些检查，否则会慢慢漏。
- 如果以后移动体验不够好，可以换 Expo / React Native（要重写 UI），或把 core 中用 Rust 重写并保留同一套 contract 与 evidence schema。

## 考虑过的替代方案

- **Rust core + Tauri + UniFFI**：仍可行，但本次选择更看重复用、单语言、迭代速度与学习成本。
- **TypeScript core + React Native / Expo**：移动体验更好，但 UI 要重写，TipTap 不能直接用；可以在 Capacitor 效果不好时再考虑。
