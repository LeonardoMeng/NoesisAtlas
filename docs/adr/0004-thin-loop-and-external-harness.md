# ADR-0004：自写薄 loop，同时用外部 harness 验证

状态：Accepted · 2026-12-23

## 背景

Claude Code 在 notes 目录上已经能做出不错的苏格拉底追问和出题；Codex 是很完善的 coding agent，但有大量与学习无关的工具、较大的 system prompt 与 token 开销。本项目的目的之一是学习 agent 开发。

## 决定

- **不 fork Codex，不搬 Codex 的代码。** 只借鉴机制：语义化流式事件、错误分类与重试、idle timeout、取消、token 记账 / 压缩、审批语义。
- **自写薄 loop**（在 `packages/core`）：
  ```
  user → context（skill + learner summary + notes）→ model.stream
       → tool calls（read / propose）→ 循环 → 最终文本 + proposals
  ```
  工具很少：只读的 search / read / context / due，加 propose_*。
- **同一套工具通过 `packages/mcp` 暴露给 Claude Code / Codex**，用于快速验证教学协议；两条路径写同一份 evidence schema。
- 先 mock provider 测 loop，再接 OpenAI Responses API。

## 后果

- 不用维护一个通用 coding agent 的表面积；代码少、可学习。
- 外部 harness 的验证结果可以反馈 skill / 工具设计。
- 因为两条运行时共用工具与状态，需要保证行为一致（契约测试）。
- 外部 harness 不能拿它自己的文件写工具改真实 vault（用 read / propose 工具；试验用 scratch vault）。

## 考虑过的替代方案

- **fork Codex**：被拒。177 个 crate、大量用不到的能力；token 与维护成本高。
- **只依赖 Claude Code，不写 loop**：被拒。项目目标包含学习 agent 开发；且长期需要自己的控制。
- **从第一天就写完整 loop**：被拒。先用 mock 与外部 harness 降低风险。
