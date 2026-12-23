# ADR-0002：Rust core、Tauri UI 与 UniFFI 的边界

状态：Superseded by ADR-0005 · 2026-12-23

> 本文的 Rust core + Tauri + UniFFI 选择已被 ADR-0005 取代；保留作决策历史。

## 背景

NoesisAtlas 要同时跑在桌面和 iOS / Android；agent 的核心要能在手机上离线运行（除了模型请求）。同时，用户想借这个项目学习 agent 开发。

## 决定

- core 是 **Rust library**，一个 workspace：`na-core`（纯领域 + agent loop）、`na-vault`、`na-llm`、`na-ffi`、`na-mcp`、`na-cli`。
- `na-core` 不依赖平台 API、文件系统或 HTTP。它只依赖 port trait（`Vault`、`ModelProvider`、`Clock`、…）与纯数据结构。
- UI 用 **Tauri v2 + 一套共享的 React / TipTap Web UI**。Tauri command + event channel 调 core。
- 在 Tauri 应用里**不经过 UniFFI**：Rust 与 WebView 由 Tauri 连接。
- `na-ffi` 用 **UniFFI** 暴露一个粗粒度的 facade，留给将来的 Swift / Kotlin 原生客户端或 SDK：
  `Engine.open(vaultPath, config)`、`engine.send(...)`、`engine.nextEvent()`、`engine.resolveProposal(id, accept)`。
- 其他接口面（MCP、CLI）也不含业务逻辑。

## 约束

- CI 检查 `na-core` 的依赖里没有 `std::fs` 直接调用、没有 http client、没有平台 crate。
- 时间与 id 从 port 注入。
- 对外的类型都 serde 化；UniFFI 类型保持值语义，不暴露生命周期 / 泛型。
- 移动端：app 私有 vault；平台差异放进适配器（文件选择器、通知、keychain）。

## 后果

- 一套 core 复用于 Tauri、UniFFI、MCP。
- UniFFI 只维护一个很小的面；Tauri 路径零 FFI 成本。
- Tauri v2 的移动端 WebView（IME / 选区）是主要风险，需要单独测试。
- Rust 学习曲线与编译时间要接受。

## 考虑过的替代方案

- **TypeScript core**：复用 Nexus 更快，但不符合本次选择；移动端嵌入与长期边界较弱。
- **各端原生 UI + UniFFI**：体验最好，但三套前端。
- **把 core 做成独立 HTTP 服务**：接口简单，但移动端离线运行困难。
