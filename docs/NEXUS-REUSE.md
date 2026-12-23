# Nexus 复用清单

> 检查对象：Nexus `/Users/parkerzhai/WorkSpace/MyMarkdownEditor`，HEAD `4100f056`（2026-12-23 工作区干净）。
> 目的：哪些东西可以带进 NoesisAtlas，哪些是旧产品的逻辑、不要带过来。
> 本文只讲**复用**，不是 Nexus 的完整架构文档。

## 结论

**UI 层可以大量复用；适配层和主进程要换；学习相关的代码只作参考。**

依据：

- `apps/desktop/src/renderer` 里没有任何 `node:` 或 `electron` 的 import；所有特权操作都经过 `window.api`（[shared/api.ts](../../MyMarkdownEditor/apps/desktop/src/shared/api.ts) 里的 `DesktopApi`）。这是一个已经存在的可替换 seam。
- 编辑器（TipTap）自成体系：整个 `renderer/src/editor/` 只有 2 处 `window.api` 调用（图片）。
- 布局层（`App.tsx` 192 行）、组件、主题 token、i18n 都无平台依赖。
- `apps/desktop/src/main` 约 2,969 行、9 个文件 import Electron —— 桌面继续用 Electron，这层可以保留；移动端要换成 Capacitor 适配。
- Nexus 构建的是「应用内嵌 learn 插件」；NoesisAtlas 是「以 agent 为主体」，因此 `learn`、`learner`、`study`、`chat`、`llm`、`mcp` 都只保留概念，不搬代码。

## 逐块判定

路径相对 `apps/desktop/src/`。

| Nexus 路径 | 判定 | 说明 |
|---|---|---|
| `renderer/src/App.tsx` | **复用（改装配）** | 三栏骨架 + 路由装配；把 home/chat/calendar 换成本项目的 module（chat / editor / today / knowledge） |
| `renderer/src/components/Sidebar.tsx` | 复用 | 侧栏；菜单内容按 NoesisAtlas 调整 |
| `renderer/src/components/PageTree.tsx` | 复用 | 页面树、拖拽、层级；注意它依赖的状态字段要保留 |
| `renderer/src/components/MainPane.tsx` | 复用 | 主区域容器 |
| `renderer/src/components/RightRail.tsx` | 复用 | 右栏 + panel registry |
| `renderer/src/components/Splitter.tsx` | 复用 | 可拖拽/键盘可调分隔条 |
| `renderer/src/components/TocColumn.tsx` | 复用 | 大纲列 |
| `renderer/src/components/TitleBar.tsx` | **保留（桌面）/ 适配（移动）** | 桌面继续用 Electron；移动 WebView 需要另一种标题栏布局 |
| `renderer/src/components/SearchPalette.tsx` | 复用 | 命令 / 搜索面板 |
| `renderer/src/components/Modal.tsx`、`Icons.tsx`、`PageMenu.tsx` | 复用 | 通用组件 |
| `renderer/src/components/SettingsDialog.tsx` | **适配** | 里面是 Nexus 的设置项；要按新设置重写内容 |
| `renderer/src/components/Chat*`（ChatPanel / ChatView / ChatSettings / ChatStart） | **不要搬** | 新项目的 Chat 由 core + 新 UI 接管；只参考交互 |
| `renderer/src/components/LearnerSection.tsx`、`MemoryView.tsx` | 不要搬 | 旧 learner harness 的界面 |
| `renderer/src/components/ProposalCard.tsx` | **参考** | 「提议 → 确认」的卡片交互值得抄；数据来自新 core |
| `renderer/src/editor/*` | **直接复用** | TipTap 编辑器：PageEditor、markdown.ts、Annotation、Math、Callout、PageLink、images、extensions 等 |
| `renderer/src/plugins/learn/*` | 不要搬 | Learn 插件（dashboard / 练习 / 题库 / 排期）；只参考 UI 思路 |
| `renderer/src/learner/*` | 不要搬 | 旧 learner harness；只保留「evidence → mastery」等概念 |
| `renderer/src/agent/*` | 不要搬 | 旧的 renderer 内 LLM loop / context / tools；新 core 重写 |
| `renderer/src/knowledge/*` | 不要搬 | 旧知识点页；新 UI 以后再设计 |
| `renderer/src/panels/*` | **复用 / 适配** | 面板注册表模式（`api.ts`、`registry.tsx`、`types.ts`）；AnnotationsPanel 随 editor 一起 |
| `renderer/src/plugins/types.ts` | **参考** | `PluginHostApi` / `PluginDefinition` 的贡献点形状；新项目用 `ModuleDefinition` |
| `renderer/src/plugins/registry.tsx` | 不要照搬 | 编译期 static 列表、且含 learn 项；新项目自己注册 modules |
| `renderer/src/store.ts` | **复用（裁剪）** | 841 行；只留 page / editor / tabs / outline / workspace / history / layout 的 slice；去掉 `navSection` 的 chat/calendar、plugin 状态、chat/learner 相关 |
| `renderer/src/styles/*` | 复用 | `app.css`、`editor.css`；配合 token |
| `renderer/src/i18n.ts`、`shared/i18n/*` | 复用（裁剪） | 词典里删掉旧插件 / learn / chat 的 key |
| `renderer/src/keymap.ts`、`typography.ts` | 适配 | 桌面快捷键；移动端需要另设 |
| `renderer/src/main.tsx`、`env.d.ts` | 适配 | 入口与 `window.api` 声明改成新的 client 注入 |
| `packages/core/src/*` | 复用 | 纯函数：frontmatter、pages |
| `packages/theme/src/*` | 复用 | 主题 token / preset（如仍沿用 Nexus 的视觉） |
| `shared/api.ts` | **裁剪** | 保留 `PageDocument`、`PageNode`、`SearchHit`、`Bootstrap` 等数据形状；删掉 llm / chats / learner / study / plugin harness 等组 |
| `preload/index.ts` | **裁剪** | 保留 Electron IPC，但裁成新的 `window.noesis`；同时做一个 mock client |
| `main/workspace.ts` | **复用（抽出）** | 扫描、frontmatter、原子写、排序、rename 重写链接、子页面转换；抽成 `NodeLocalVault`，别把 Electron 细节带进 core |
| `main/watcher.ts` | 复用 | 外部修改检测；留 Electron main；移动端不依赖 watch |
| `main/history.ts`、`main/assets.ts` | 移植 | 版本快照；图片按 sha1 存储 |
| `main/ipc.ts`、`window.ts`、`menu.ts`、`index.ts` | 保留（裁剪） | Electron 窗口 / 菜单 / IPC；裁掉旧 learn / chat 的 IPC 组 |
| `main/git.ts` | 以后 | 进入 `SyncBackend` 时再实现 |
| `main/mcp.ts` | 以后重写 | 用 `packages/mcp` 的 TS 版本重写（可复用它的 MCP SDK 用法与安全规则：127.0.0.1 / bearer / 拒绝 Origin）；旧 learner / study 工具不要 |
| `main/llm.ts` | 不要搬 | 新 `packages/llm` 替换 |
| `main/study/*` | 不要搬 | 旧 study schema（Bloom cell / probe）；新 schema 重定 |
| `main/chats.ts`、`main/user.ts`、`shared/agent.ts` | 不要搬 | 旧的对话 / 用户 / agent 类型 |
| `scripts/e2e.mjs`、`shots.mjs` | 复用 | 桌面仍是 Electron，可继续用 `playwright electron.launch`；移动端另做 Capacitor 冒烟测试 |
| `scripts/seed-fixture.mjs`、`fixtures/notes` | 复用 | 当测试 vault |
| `scripts/lint-tokens.mjs` | 可复用 | 主题 token 纪律 |
| `skills/nexus-learn/SKILL.md` | **复用并演进** | 教学 skill 的起点；去掉 Nexus MCP 的耦合，适配新工具 |
| `docs/LEARNER.md`、`docs/STUDY.md` | 参考 | 概念参考（evidence→mastery、MCP 工具面）；不照搬 schema |

## 复用时要做的 5 个改造

1. **引入 `DocumentClient` 接口**（read / save / rename / watch / revision）。Nexus 的 `window.api.pages / workspace / assets / history` 是被截断的雏形；改名为新 client，在 Electron preload 和 Capacitor 适配器里各实现一份。
2. **把 `window.api` 从全局变成注入。** React context / prop 都可以；测试传 mock。Nexus 有 83 处引用，改起来机械但要细心。
3. **裁剪 store。** `store.ts` 的 `navSection: 'home' | 'chat' | 'calendar'`、`activePlugin` / `pluginScreen` / `pluginArgs` 等是旧产品概念；新 shell 用 modules，不照抄。保留 page、tabs、outline、saveState、revision、conflict、draft 等。
4. **`DesktopApi` 分组裁剪。** 见上表：保留 notes 相关，删掉 llm / chats / learner / study / plugin harness。新 core 的接口重新设计（chat / session / proposal / evidence）。
5. **保留 Electron 桌面，隔离平台细节。** 桌面继续用 Electron 的 TitleBar / 原生菜单 / 快捷键；移动端用 Capacitor 时换成 WebView 布局，并处理软键盘 / IME。

## 不要带进 NoesisAtlas 的东西

- `renderer/src/plugins/learn/` 及所有 learn / learner / study 状态。
- `renderer/src/agent/`（旧的 renderer 内 agent loop）和 `shared/agent.ts`。
- `main/llm.ts`、`main/mcp.ts`、`main/chats.ts`、`main/user.ts`、`main/study/`。
- `docs/PLAN.md` 里 Nexus 的编辑器计划（主题编辑器、dmg 打包等）。

只保留它们的**经验**：evidence 是事实、mastery 派生；propose → accept；MCP 的本地安全策略；skill 的语气与苏格拉底 / 费曼切换。

## 搬运顺序（建议）

1. 建 `ui/`：先复制 `editor/` + `styles/` + `packages/core` + `packages/theme`，配一个 `MemoryClient` 跑通编辑器。
2. 复制 `renderer/src/components`（去掉 Chat* / Learner* / Memory*）与 `App.tsx` 布局，换成新的 module 列表。
3. 把 `store.ts` 裁成页面 / 编辑器 slice。
4. 实现 `DocumentClient` 的 Electron 版本（preload + IPC），并把 `main/workspace.ts` 抽成 `NodeLocalVault`；移动端另写一个 `CapacitorVault`。
5. 接上 core 的 Chat；最后才考虑完整的编辑器写回。

## 检查方法（可复现）

```bash
cd /Users/parkerzhai/WorkSpace/MyMarkdownEditor
grep -rn "from 'node:\|from 'electron'" apps/desktop/src/renderer/src   # 无结果
grep -rn 'window\.api' apps/desktop/src/renderer/src | wc -l            # ~83 处
grep -rln "from 'electron'" apps/desktop/src/main | wc -l              # 9 个文件
wc -l apps/desktop/src/main/*.ts                                       # ~2969 行
```
