import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  InvalidVaultPathError,
  VaultConflictError,
  type Vault,
} from "@noesis/core";
import { MemoryVault, NodeLocalVault } from "../src/index";

interface VaultFactory {
  name: string;
  create(): Promise<{ vault: Vault; cleanup(): Promise<void> }>;
}

const factories: VaultFactory[] = [
  {
    name: "MemoryVault",
    async create() {
      return { vault: new MemoryVault(), cleanup: async () => {} };
    },
  },
  {
    name: "NodeLocalVault",
    async create() {
      const root = await mkdtemp(join(tmpdir(), "noesis-vault-test-"));
      return {
        vault: new NodeLocalVault(root),
        cleanup: () => rm(root, { recursive: true, force: true }),
      };
    },
  },
];

const encoder = new TextEncoder();

for (const factory of factories) {
  describe(factory.name, () => {
    it("writes, reads and enforces compare-and-set revisions", async () => {
      const { vault, cleanup } = await factory.create();
      try {
        expect(await vault.read("notes/a.md")).toBeNull();

        const firstRevision = await vault.write(
          "notes/a.md",
          encoder.encode("one"),
        );
        const firstRead = await vault.read("notes/a.md");
        expect(firstRead?.bytes).toEqual(encoder.encode("one"));
        expect(firstRead?.revision).toBe(firstRevision);

        await expect(
          vault.write("notes/a.md", encoder.encode("two"), "wrong-revision"),
        ).rejects.toBeInstanceOf(VaultConflictError);
        expect(await vault.read("notes/a.md")).toEqual(firstRead);

        const secondRevision = await vault.write(
          "notes/a.md",
          encoder.encode("two"),
          firstRevision,
        );
        expect(secondRevision).not.toBe(firstRevision);
        expect(await vault.read("notes/a.md")).toMatchObject({
          bytes: encoder.encode("two"),
          revision: secondRevision,
        });
      } finally {
        await cleanup();
      }
    });

    it("rejects absolute paths and traversal", async () => {
      const { vault, cleanup } = await factory.create();
      try {
        for (const badPath of [
          "/etc/passwd",
          "../escape.txt",
          "notes/../../escape.txt",
          "notes//a.md",
        ]) {
          await expect(
            vault.write(badPath, encoder.encode("x")),
          ).rejects.toBeInstanceOf(InvalidVaultPathError);
          await expect(vault.read(badPath)).rejects.toBeInstanceOf(
            InvalidVaultPathError,
          );
        }
      } finally {
        await cleanup();
      }
    });

    it("lists direct children, renames, and deletes", async () => {
      const { vault, cleanup } = await factory.create();
      try {
        await vault.write("notes/a.md", encoder.encode("a"));
        await vault.write("notes/b.md", encoder.encode("b"));
        await vault.write("notes/sub/c.md", encoder.encode("c"));

        expect(await vault.list("notes")).toEqual([
          { name: "a.md", kind: "file" },
          { name: "b.md", kind: "file" },
          { name: "sub", kind: "directory" },
        ]);
        expect(await vault.list("missing")).toEqual([]);

        await vault.rename("notes/a.md", "notes/renamed.md");
        expect(await vault.read("notes/a.md")).toBeNull();
        expect(await vault.read("notes/renamed.md")).not.toBeNull();

        await vault.delete("notes/renamed.md");
        expect(await vault.read("notes/renamed.md")).toBeNull();
      } finally {
        await cleanup();
      }
    });
  });
}
