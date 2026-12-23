# 第六轮：Vault + 追加式 SessionLog + 启动恢复

> 接续 [第五轮](05-session-events-context-builder-codex-comparison.md)。
> 这一轮把上一轮的 in-memory `Session` 落到磁盘：**Vault port + NodeLocalVault / MemoryVault + SessionLog（JSONL）**。
> CLI 每次启动会从 `.noesis-vault/` 里加载已有 session，退出再启动可以接着聊。

## 数据流

```text
CLI 启动
  invocationDir = INIT_CWD ?? cwd
  vaultRoot = resolve(invocationDir, NOESIS_VAULT ?? ".noesis-vault")
  vault = new NodeLocalVault(vaultRoot)
  sessionLog = new SessionLog(vault)
  session = await sessionLog.load(NOESIS_SESSION ?? "default")
     └─ .noesis/users/me/sessions/<session-id>.jsonl
          每行一个 SessionEvent（带 id / at）

每一轮:
  runTurn({ session, userInput, instructions, tools, onSessionEvent })
     ├─ session.append(user_message)  → onSessionEvent(event)
     │                                     → sessionLog.append(session.id, event)
     │                                        → vault.read + vault.write(ifRevision)
     ├─ buildModelRequest(session) → model.stream
     ├─ completed → session.append(assistant_message) → 持久化
     ├─ tool → session.append(tool_result) → 持久化
     └─ ...
```

关键点：**日志里存的是 `SessionEvent`，不是 `ModelRequest`，也不是 `ResponseEvent`。** 请求仍然是每次现算的投影。

## 新增的文件

| 文件 | 作用 |
|---|---|
| [`packages/core/src/vault.ts`](../../packages/core/src/vault.ts) | `Vault` 端口接口；`VaultFile`、`VaultEntry`、`VaultConflictError`、`InvalidVaultPathError` |
| [`packages/core/src/session-log.ts`](../../packages/core/src/session-log.ts) | JSONL append / load；路径固定为 `.noesis/users/me/sessions/<id>.jsonl` |
| [`packages/core/src/session.ts`](../../packages/core/src/session.ts) | `SessionEvent` 加 `id` / `at`；`Session` 加 `id`、可注入的 `now` / `nextId` |
| [`packages/vault/src/memory-vault.ts`](../../packages/vault/src/memory-vault.ts) | 测试用内存 Vault |
| [`packages/vault/src/node-local-vault.ts`](../../packages/vault/src/node-local-vault.ts) | Node `fs` 实现：本地目录、临时文件写、rename、revision |
| [`packages/vault/src/path.ts`](../../packages/vault/src/path.ts) | 相对路径校验 |
| [`packages/cli/src/main.ts`](../../packages/cli/src/main.ts) | 启动加载 session；每个 `SessionEvent` 通过 `onSessionEvent` 落盘 |

## Vault port

```ts
export interface Vault {
  read(path: RelPath): Promise<VaultFile | null>;
  write(
    path: RelPath,
    bytes: Uint8Array,
    ifRevision?: Revision,
  ): Promise<Revision>;
  list(dir: RelPath): Promise<VaultEntry[]>;
  delete(path: RelPath): Promise<void>;
  rename(from: RelPath, to: RelPath): Promise<void>;
}
```

- `Revision` 是内容的 SHA-256 hex（`revision.ts`）。
- 带 `ifRevision` 的写是 compare-and-set：如果当前 revision 不匹配就抛 `VaultConflictError`。
- `NodeLocalVault.write` 先写同目录临时文件，再 `rename` 到目标（避免读到半写文件），并自动 `mkdir -p` 父目录。
- 路径校验拒绝绝对路径、`..`、空 segment、反斜杠和 NUL；`NodeLocalVault` 还会确认 resolve 之后仍在 root 内。
- `NodeLocalVault` 不跟随目录列表里的 symlink（`list` 过滤掉 symlink）。
- `MemoryVault` 提供相同契约，core 的测试可以不碰文件系统。

## SessionEvent 的元数据

```ts
export interface SessionEventMeta {
  id: string;
  at: string;
}

export type SessionEvent = SessionEventDraft & SessionEventMeta;
```

- `Session.append(draft)` 会补上 `id`（默认 `crypto.randomUUID()`）和 `at`（默认 `new Date().toISOString()`）。
- `SessionOptions` 可以注入 `now` / `nextId`；测试用固定值，断言稳定。
- 加载时，`Session` 的构造参数接收已经带 `id/at` 的 `events`，不会重新生成。

## SessionLog

```text
.noesis/
  users/me/
    sessions/
      <session-id>.jsonl      ← 每行一个 SessionEvent JSON
```

`SessionLog`：

- `load(sessionId)`：文件不存在→返回一个空的新 `Session`；存在→按行解析、校验 shape，然后 `new Session({ id, events })`。
- `append(sessionId, event)`：读文件（带 revision），在末尾加一行 JSON，再用 `ifRevision` 写回。
- 如果一行不是合法 JSON，或 `type` / 字段形状不对，load 会抛出带文件名、行号的错误。
- sessionId 只允许 `[A-Za-z0-9._-]+`，避免路径注入。

CLI 的行为：

```text
Vault: /.../.noesis-vault
Session: default (0 events loaded)
你: ...
```

重启：

```text
Vault: /.../.noesis-vault
Session: default (4 events loaded)
你: ...
```

默认 vault 是「执行 npm 命令的目录」下的 `.noesis-vault/`（优先用 `INIT_CWD`），可以用 `NOESIS_VAULT=...` 覆盖；session id 默认 `default`，可用 `NOESIS_SESSION=...` 覆盖。`.noesis-vault/` 已加入 `.gitignore`。

## `onSessionEvent`：把「追加」和「持久化」接起来

`runTurn` 的输入新增：

```ts
onSessionEvent?: (event: SessionEvent) => void | Promise<void>;
```

每 `session.append(draft)` 之后会 `await onSessionEvent?.(event)`。CLI 传 `(event) => sessionLog.append(session.id, event)`，所以：

- 用户消息在调模型前就落盘；
- assistant message 在收到 `completed` 后落盘；
- 每个 tool result 在写回上下文前落盘；
- 持久化失败会让 `runTurn` 抛出，不会静默丢失历史。

## 与 Codex 对比

| | NoesisAtlas 这一版 | Codex |
|---|---|---|
| 会话事实 | `SessionEvent[]`，append-only JSONL | rollout JSONL（`ResponseItem` / rollout items 等） |
| 存放位置 | `<vault>/.noesis/users/me/sessions/<id>.jsonl` | Codex home 的 rollout，由 `thread-store`/`rollout` crate 管理 |
| 恢复/续聊 | `SessionLog.load(id)` 读回事件 | `thread/resume` 等；还有线程列表、fork、归档 |
| 查询索引 | 无 | 另有 SQLite 状态库做派生索引（不是事实来源） |
| 写入元数据 | `id` / `at` | item id、call id、thread id、rollout id、时间等 |
| 写入可靠性 | 每次 read→modify→write，写前校验 revision；Node 用临时文件+rename | rollout recorder 有 `pending_items` 队列，append 成功才出队、可重试 |
| 多设备合并 | 还没考虑 device 分文件 / 去重 | thread/rollout 的迁移、id 等机制；NA schema 设计里是 device 分 evidence 文件 |
| 写入方 | `runTurn` → `onSessionEvent` → `SessionLog` | session 内多个写入点，统一经过 session/rollout 记录 |
| 并发保护 | `ifRevision` 内容 hash（但 read 与 write 间无真正锁） | 存储层的并发/锁处理更复杂 |
| 文件系统抽象 | 我们自己的 `Vault` port + Memory/NodeLocal | 文件工具走 sandbox；rollout 有独立存储抽象 |

共同思想：

1. **append-only 的会话日志是事实来源。** 派生缓存/索引（以后可能做）不能替代它。
2. **日志里仍用我们自己的结构**（`SessionEvent`），不是 provider 的 wire format。
3. **写入要在模型进入下一步之前落盘**（用户消息在采样前、tool result 在下一轮采样前）。
4. **读回 = 回放日志，得到与原来等价的 session**，再投影成下一次 `ModelRequest`。

这里还**没做** Codex 的那些：rollout 的压缩/搜索/迁移、SQLite 索引、resume 协议、多会话列表、thread id 之外的 metadata、多设备冲突合并。Vault 目前也只有本地两种实现，`SyncBackend` 还没有。

## 验证

- `@noesis/core`：15 个测试（新增 metadata 断言、`onSessionEvent` 顺序测试）
- `@noesis/llm`：21 个测试（不变）
- `@noesis/vault`：11 个测试（两个 Vault 实现共用 3 组接口测试 + SessionLog 5 个测试）
  - 读写 / CAS revision / 拒绝绝对路径和 `..` / list / rename / delete
  - SessionLog 往返、缺失文件、reload 后继续 append、非法 session id、坏 JSON 行、错误事件 shape
- 手动两进程验证：
  ```bash
  NOESIS_VAULT=/tmp/noesis-vault printf '第一句\n/exit\n' | npm run dev
  NOESIS_VAULT=/tmp/noesis-vault printf '第二句\n/exit\n' | npm run dev
  ```
  第二次启动显示 `Session: default (4 events loaded)`，日志从 4 行变成 8 行。

## 还没做 / 下一步候选

- 真正开始 domain：`Evidence` / `Point` / `Proposal` / mastery 派生；
- `schema_version` 与迁移；
- session 列表 / 新建 / 选择，以及外部 harness 的接入；
- symlink 越界检查、并发锁、Vault 抽象是否要更严格贴合 ADR-0001 的完整接口；
- `.noesis-vault/` 之外的配置（API key 走 `SecretStore`，不要放 vault）。
