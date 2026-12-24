# ADR-0003：Evidence 是唯一事实，mastery 派生；evidence 自动入库，其他写入走 proposal

状态：Accepted · 2026-12-23（2026-12-24 修订：evidence 由「用户确认后追加」改为「校验后自动入库」；补充撤销记录的格式）

## 背景

学习者最大的问题是「假知道」。要判断「会不会」，需要可信的记录；设备会离线、会多端同步；模型会产生幻觉。Nexus 已有两条经验：evidence 是事实、mastery 从 evidence 推导；agent 只能「提议」、人采纳后才执行。

## 决定

1. **唯一 canonical 的 evidence 流。** 不再有并列的「learner 掌握度」和「study cell」两套模型。chat、quiz、外部 harness 都写同一种 evidence。
2. **Evidence 只追加，按设备分文件**：`users/me/devices/<device-id>/evidence.jsonl`。合并时按事件 id 去重，派生结果重新计算，因此多设备同步不需要合并 mastery。
3. **mastery / due / weak points 都是纯函数派生**，不落盘（缓存可丢弃、不进 git）。
4. **模型不写分数**：模型报告它观察到的 outcome / hint level / misconception。core 校验通过后直接追加 evidence，不需要用户确认。校验至少包括：引用的原话出现在用户这次的消息里、知识点存在、没有重复提交。
5. **对笔记、知识点的修改一律通过 proposal**：
   ```
   Proposal { id, kind, baseRevision, preview, payload, status }
   status: pending | accepted | rejected | superseded
   ```
   模型没有直接写文件的工具；接受时校验 `baseRevision` 防覆盖。
6. 会话 transcript 自动落盘，不算知识状态写入。
7. **Evidence 入库后不修改、不删除。** 撤销或异议以追加记录的方式表达，指向原记录的 id；派生 mastery 时一并计算。由 Evidence 页提供撤销和恢复。撤销记录和 evidence 写在同一个文件里：
   ```
   Retraction { type: "retraction", schemaVersion, id, at, target, scope, note? }
   scope: record | misconception
   ```
   - `scope: record` 撤销整条记录；`scope: misconception` 只撤销其中的误解，答题结果保留。
   - 恢复 = 再追加一条，`target` 指向那条撤销记录。
   - 误解「已撤销」表示老师判断错了；「已解除」（`resolves`）表示学习者后来答对了。撤销一条带 `resolves` 的记录，它解除过的误解会重新变成未解除。
   - 撤销过的回答不会被再次记录。

## 后果

- 任何「这个学员会什么」都能用同一份 evidence 解释 / 回放。
- 换 mastery 公式不用改历史数据。
- 测试可以只构造 evidence 来验证派生逻辑。
- 学习过程不会被 evidence 的确认打断。
- 代价：core 只能核对原话，查不出层、outcome、hint level 判断得对不对；判断错的记录会先影响 mastery，直到被撤销。
- 代价：不认识撤销记录的旧版本读到它会报错，所以同步的每台设备都要先升级。
- 代价：要写去重 / 重算逻辑、UI 要解释「为什么掌握度是 0.3」；v1 可以先只保留少量字段。

## 考虑过的替代方案

- **直接存 mastery 数值**：被拒。同步冲突，公式不可改，无法解释。
- **让模型直接给 0–5 分**：被拒。不可靠，无法审计。
- **agent 直接改文件**：被拒。容易误改、难回滚；改为 proposal。
- **evidence 也要用户确认**（本 ADR 的原方案）：2026-12-24 改为自动入库，之后用管理界面处理。
- **两套并行状态（learner + study）**：被拒。Nexus 的教训：同一个问题会有两个答案。
