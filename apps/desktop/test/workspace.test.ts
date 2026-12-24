import { mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { imageUrl } from "../src/bridge";
import { serveImage } from "../src/main/images";
import { openWorkspace, type OpenWorkspace } from "../src/main/workspace";

let root: string;
let opened: OpenWorkspace;
const onChange = vi.fn();

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "noesis-notes-"));
  await mkdir(join(root, "Rust"));
  await mkdir(join(root, "images"));
  await mkdir(join(root, ".git"));
  await writeFile(join(root, "Rust/_index.md"), "---\ntitle: Rust 语言\n---\n\nborrow");
  await writeFile(join(root, "Rust/Moves.md"), "# Ownership");
  await writeFile(join(root, "2024.md"), "---\ntitle: 2024\norder: 9\n---\n");
  await writeFile(join(root, "images/a b.png"), "png");
  await writeFile(join(root, ".git/HEAD.md"), "hidden");
  onChange.mockClear();
  const workspace = openWorkspace(root, onChange);
  if (!workspace) {
    throw new Error("workspace did not open");
  }
  opened = workspace;
});

afterEach(async () => {
  opened.close();
  await rm(root, { recursive: true });
});

it("lists notes and folders, without images and hidden files", async () => {
  const pages = await opened.notes.list();
  expect(pages.map((page) => [page.relPath, page.title, page.type])).toEqual([
    ["Rust", "Rust 语言", "folder"],
    ["2024.md", "2024", "note"],
  ]);
  expect(pages[0]?.children.map((page) => page.relPath)).toEqual(["Rust/Moves.md"]);
});

it("reads a page with the file's own modification time", async () => {
  const page = await opened.notes.read("Rust/Moves.md");
  const { mtimeMs } = await stat(join(root, "Rust/Moves.md"));
  expect(page).toMatchObject({ title: "Moves", markdown: "# Ownership", mtime: mtimeMs });
  await expect(opened.notes.read("Missing.md")).rejects.toThrow("not found");
  await expect(opened.notes.read("Missing")).rejects.toThrow("not found");
  await expect(opened.notes.read("../outside.md")).rejects.toThrow("Invalid vault path");
});

it("serves images and nothing else", async () => {
  const fetchImage = (path: string) => serveImage(opened.vault, imageUrl(path));
  const image = await fetchImage("images/a%20b.png");
  expect(image.headers.get("content-type")).toBe("image/png");
  expect(await image.text()).toBe("png");
  expect((await fetchImage("images/a b.png")).status).toBe(200);
  expect((await fetchImage("images/none.png")).status).toBe(404);
  expect((await fetchImage("Rust/Moves.md")).status).toBe(404);
});

it("reports changes to notes but not to hidden files", async () => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  onChange.mockClear();
  await writeFile(join(root, ".git/index"), "x");
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(onChange).not.toHaveBeenCalled();
  await writeFile(join(root, "Rust/Moves.md"), "# Changed");
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), 2000);
});

it("does not open a path that is not a folder", () => {
  expect(openWorkspace(join(root, "2024.md"), onChange)).toBeNull();
  expect(openWorkspace(join(root, "gone"), onChange)).toBeNull();
});
