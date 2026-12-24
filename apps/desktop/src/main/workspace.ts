import { statSync } from "node:fs";
import { basename, resolve } from "node:path";
import type { Workspace } from "@noesis/ui/documents";
import { createVaultNotes, type VaultNotes } from "@noesis/ui/notes/vault-notes";
import { NodeLocalVault } from "@noesis/vault";
import { watchFolder } from "./watch";

export interface OpenWorkspace {
  info: Workspace;
  vault: Pick<NodeLocalVault, "read">;
  notes: VaultNotes;
  close(): void;
}

/** Opens a notes folder for reading; null when it is not a folder. */
export function openWorkspace(
  path: string,
  onChange: () => void,
): OpenWorkspace | null {
  const root = resolve(path);
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    return null;
  }
  const vault = new NodeLocalVault(root);
  return {
    info: { root, name: basename(root) },
    vault,
    notes: createVaultNotes(vault),
    close: watchFolder(root, onChange),
  };
}
