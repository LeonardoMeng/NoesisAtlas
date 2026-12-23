import {
  VaultConflictError,
  type Vault,
  type VaultEntry,
  type VaultFile,
} from "@noesis/core";
import { normalizeVaultPath } from "./path";
import { revisionOf } from "./revision";

export class MemoryVault implements Vault {
  private readonly files = new Map<string, Uint8Array>();

  async read(path: string): Promise<VaultFile | null> {
    const key = normalizeVaultPath(path);
    const bytes = this.files.get(key);
    if (bytes === undefined) {
      return null;
    }
    const copy = bytes.slice();
    return { bytes: copy, revision: revisionOf(copy) };
  }

  async write(
    path: string,
    bytes: Uint8Array,
    ifRevision?: string,
  ): Promise<string> {
    const key = normalizeVaultPath(path);
    if (key === "") {
      throw new Error("Cannot write to the vault root");
    }

    const current = this.files.get(key);
    if (
      ifRevision !== undefined &&
      (current === undefined || revisionOf(current) !== ifRevision)
    ) {
      throw new VaultConflictError(key);
    }

    const copy = bytes.slice();
    this.files.set(key, copy);
    return revisionOf(copy);
  }

  async list(dir: string): Promise<VaultEntry[]> {
    const prefixKey = normalizeVaultPath(dir);
    const prefix = prefixKey === "" ? "" : `${prefixKey}/`;
    const entries = new Map<string, "file" | "directory">();

    for (const key of this.files.keys()) {
      if (!key.startsWith(prefix)) {
        continue;
      }
      const rest = key.slice(prefix.length);
      if (rest === "") {
        continue;
      }
      const parts = rest.split("/");
      const name = parts[0];
      if (name === undefined) {
        continue;
      }
      entries.set(name, parts.length > 1 ? "directory" : "file");
    }

    return Array.from(entries, ([name, kind]) => ({ name, kind })).sort(
      (left, right) => left.name.localeCompare(right.name),
    );
  }

  async delete(path: string): Promise<void> {
    const key = normalizeVaultPath(path);
    if (key === "") {
      throw new Error("Cannot delete the vault root");
    }
    this.files.delete(key);
  }

  async rename(from: string, to: string): Promise<void> {
    const fromKey = normalizeVaultPath(from);
    const toKey = normalizeVaultPath(to);
    const bytes = this.files.get(fromKey);
    if (bytes === undefined) {
      throw new Error(`File not found: ${fromKey}`);
    }
    this.files.delete(fromKey);
    this.files.set(toKey, bytes);
  }
}
