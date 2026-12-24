import { randomUUID } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import {
  InvalidVaultPathError,
  VaultConflictError,
  type Vault,
  type VaultEntry,
  type VaultFile,
} from "@noesis/core";
import { normalizeVaultPath, toPathSegments } from "./path";
import { revisionOf } from "./revision";

export class NodeLocalVault implements Vault {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  async read(path: string): Promise<VaultFile | null> {
    const absolute = this.resolveInside(path);
    try {
      const [bytes, { mtimeMs }] = await Promise.all([
        readFile(absolute),
        stat(absolute),
      ]);
      return {
        bytes: new Uint8Array(bytes),
        revision: revisionOf(bytes),
        modifiedAt: mtimeMs,
      };
    } catch (error) {
      if (isErrno(error, "ENOENT")) {
        return null;
      }
      throw error;
    }
  }

  async write(
    path: string,
    bytes: Uint8Array,
    ifRevision?: string,
  ): Promise<string> {
    const normalized = normalizeVaultPath(path);
    if (normalized === "") {
      throw new InvalidVaultPathError(path);
    }
    const absolute = this.resolveInside(normalized);

    if (ifRevision !== undefined) {
      const current = await this.read(normalized);
      if (!current || current.revision !== ifRevision) {
        throw new VaultConflictError(normalized);
      }
    }

    await mkdir(dirname(absolute), { recursive: true });
    const temporary = `${absolute}.${process.pid}.${randomUUID()}.tmp`;

    try {
      await writeFile(temporary, bytes);
      await rename(temporary, absolute);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }

    return revisionOf(bytes);
  }

  async list(dir: string): Promise<VaultEntry[]> {
    const absolute = this.resolveInside(dir);
    try {
      const entries = await readdir(absolute, { withFileTypes: true });
      const result: VaultEntry[] = entries
        .filter((entry) => !entry.isSymbolicLink())
        .map((entry): VaultEntry => ({
          name: entry.name,
          kind: entry.isDirectory() ? "directory" : "file",
        }));
      return result.sort((left, right) => left.name.localeCompare(right.name));
    } catch (error) {
      if (isErrno(error, "ENOENT")) {
        return [];
      }
      throw error;
    }
  }

  async delete(path: string): Promise<void> {
    const normalized = normalizeVaultPath(path);
    if (normalized === "") {
      throw new InvalidVaultPathError(path);
    }
    await rm(this.resolveInside(normalized), { recursive: true, force: true });
  }

  async rename(from: string, to: string): Promise<void> {
    const source = this.resolveInside(from);
    const destination = this.resolveInside(to);
    await mkdir(dirname(destination), { recursive: true });
    await rename(source, destination);
  }

  private resolveInside(path: string): string {
    const segments = toPathSegments(path);
    const absolute = resolve(this.root, ...segments);
    if (absolute !== this.root && !absolute.startsWith(`${this.root}${sep}`)) {
      throw new InvalidVaultPathError(path);
    }
    return absolute;
  }
}

function isErrno(error: unknown, code: string): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error as NodeJS.ErrnoException).code === code
  );
}
