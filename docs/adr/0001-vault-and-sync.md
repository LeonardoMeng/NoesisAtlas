# ADR-0001：Vault 与 SyncBackend 是两个接口

状态：Accepted · 2026-12-23

## 背景

需求是「基于文件系统，通过 git 或 Google Drive 同步；这部分做成接口，可以替换其他文件系统实现」。

但 git 和 Google Drive 不是文件系统：它们有 pull / push、冲突、revision、OAuth、延迟和可变的 remote id。如果把它们当作 `FileSystem` 的另一种实现，这些语义会漏进 core。

## 决定

拆成两个 port：

- **`Vault`**：core 能看到的本地工作副本。list / read / write / rename / delete / stat / watch；带 `Revision`（内容 hash）与 `VaultCapabilities`。实现有 `NodeLocalVault`（桌面文件夹）、`CapacitorVault`（app 私有目录）、`MemoryVault`（测试）。
- **`SyncBackend`**：一个独立服务。status / pull / push / 冲突报告。实现是 Git、Google Drive、iCloud 等。它把远端同步到本地 vault，**core 从不调用它**。

细节：

- 写操作是 compare-and-set：`write(path, bytes, ifRevision?)`，revision 不匹配就失败。
- 同步冲突显式报告，不静默合并；非 Markdown 的冲突保留两份。
- 移动端走 app 私有 vault + 导入 / 导出；与桌面共享文件靠 SyncBackend 或导出。

## 后果

- core 不需要知道网络 / git / Drive 的存在；换同步方式只换一个适配器。
- 测试用 `MemoryVault`。
- 需要维护两个 interface，但边界清楚。
- 以后若要支持 git 的版本历史 / diff，可以作为 SyncBackend 的能力，不用污染 Vault。

## 考虑过的替代方案

- **一个 `FileSystem` 接口，git / Drive 是另一种实现**：被拒。它们的语义不同，会让 core 到处判断能力。
- **core 直接调用 git / Drive API**：被拒。测试与可移植性都差。
