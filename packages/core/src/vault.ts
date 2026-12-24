export type RelPath = string;
export type Revision = string;

export interface VaultFile {
  bytes: Uint8Array;
  revision: Revision;
  /** Milliseconds since the epoch, where the backend knows it. */
  modifiedAt?: number;
}

export interface VaultEntry {
  name: string;
  kind: "file" | "directory";
}

/**
 * Local working copy of a vault. Core never touches the filesystem directly.
 * All paths are relative to the vault root.
 */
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

export class VaultConflictError extends Error {
  constructor(path: string) {
    super(`Revision mismatch for ${path}`);
    this.name = "VaultConflictError";
  }
}

export class InvalidVaultPathError extends Error {
  constructor(path: string) {
    super(`Invalid vault path: ${path}`);
    this.name = "InvalidVaultPathError";
  }
}
