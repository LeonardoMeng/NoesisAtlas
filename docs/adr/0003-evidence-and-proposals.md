# ADR-0003：Evidence 是唯一事实，mastery 派生，写入走 proposal

状态：Accepted · 2026-12-23

## 背景

学习者最大的问题是「假知道」。要判断「会不会」，需要可信的记录；设备会离线、会多端同步；模型会产生幻觉。Nexus 已有两条经验：evidence 是事实、mastery 从 evidence 推导；agent 只能「提议」、人采纳后才执行。

## 决定

1. **唯一 canonical 的 evidence 流。** 不再有并列的「learner 掌握度」和「study cell」两套模型。chat、quiz、外部 harness 都写同一种 evidence。
2. **Evidence 只追加，按设备分文件**：`users/me/devices/<device-id>/evidence.jsonl`。合并时按事件 id 去重，派生结果重新计算，因此多设备同步不需要合并 mastery。
3. **mastery / due / weak points 都是纯函数派生**，不落盘（缓存可丢弃、不进 git）。
4. **模型不写分数**：模型报告它观察到的 outcome / hint level / misconception；core 可以把它包装成 proposal，用户确认后追加 evidence。
5. **对笔记、知识点、evidence 的修改一律通过 proposal**：
   ```
   Proposal { id, kind, baseRevision, preview, payload, status }
   status: pending | accepted | rejected | superseded
   ```
   模型没有直接写文件的工具；接受时校验 `baseRevision` 防覆盖。
6. 会话 transcript 自动落盘，不算知识状态写入。

## 后果

- 任何「这个学员会什么」都能用同一份 evidence 解释 / 回放。
- 换 mastery 公式不用改历史数据。
- 测试可以只构造 evidence 来验证派生逻辑。
- 代价：要写去重 / 重算逻辑、UI 要解释「为什么掌握度是 0.3」；v1 可以先只保留少量字段。

## 考虑过的替代方案

- **直接存 mastery 数值**：被拒。同步冲突，公式不可改，无法解释。
- **让模型直接给 0–5 分**：被拒。不可靠，无法审计。
- **agent 直接改文件**：被拒。容易误改、难回滚；改为 proposal。
- **两套并行状态（learner + study）**：被拒。Nexus 的教训：同一个问题会有两个答案。
