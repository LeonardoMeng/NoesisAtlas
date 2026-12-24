import { expect, it } from "vitest";
import { buildInstructions, createPoint, loadPoints, type Vault } from "../src/index";

/** Just enough of a vault; the real ones live in @noesis/vault. */
function makeVault(): Vault {
  const files = new Map<string, Uint8Array>();
  return {
    read: async (path) => {
      const bytes = files.get(path);
      return bytes ? { bytes, revision: "r" } : null;
    },
    write: async (path, bytes) => {
      files.set(path, bytes);
      return "r";
    },
    list: async (dir) =>
      [...files.keys()]
        .filter((path) => path.startsWith(`${dir}/`))
        .map((path) => ({ name: path.slice(dir.length + 1), kind: "file" })),
    delete: async () => {},
    rename: async () => {},
  };
}

it("creates points that loadPoints accepts", async () => {
  const vault = makeVault();
  expect(await createPoint(vault, " Query, Key & Value ")).toEqual({
    id: "query-key-value",
    title: "Query, Key & Value",
  });
  expect((await createPoint(vault, "注意力机制")).id).toBe("注意力机制");
  expect((await createPoint(vault, "../..")).id).toBe("point");
  expect(await loadPoints(vault)).toHaveLength(3);
});

it("keeps one point per title and one id per point", async () => {
  const vault = makeVault();
  const first = await createPoint(vault, "Move semantics");
  expect(await createPoint(vault, "Move semantics")).toEqual(first);
  expect((await createPoint(vault, "Move-semantics")).id).toBe("move-semantics-2");
  await expect(createPoint(vault, "  ")).rejects.toThrow("needs a title");
});

it("lists points in learning order and keeps their details", async () => {
  const vault = makeVault();
  const save = (point: Record<string, unknown>) =>
    vault.write(`.noesis/points/${point.id}.json`, new TextEncoder().encode(JSON.stringify(point)));
  const attention = {
    id: "attention",
    title: "Attention",
    domain: "Transformer",
    order: 2,
    keyPoints: [{ title: "QKV" }],
    prerequisites: ["vectors"],
  };
  await save({ id: "added-later", title: "Added later" });
  await save(attention);
  await save({ id: "vectors", title: "Vectors", order: 1 });
  const points = await loadPoints(vault);
  expect(points.map((point) => point.id)).toEqual(["vectors", "attention", "added-later"]);
  expect(points[1]).toEqual(attention);
  expect(buildInstructions(points)).toContain("- attention: Attention (covers QKV)");
  expect(buildInstructions(points)).toContain("Write everything in English");
  expect(buildInstructions([], [], "zh")).toContain("Write everything in Simplified Chinese");

  await save({ id: "bad", title: "Bad", keyPoints: ["QKV"] });
  await expect(loadPoints(vault)).rejects.toThrow("bad.json");
});
