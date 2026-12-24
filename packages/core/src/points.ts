import type { Vault } from "./vault";

/** A knowledge point that evidence can refer to. */
export interface Point {
  id: string;
  title: string;
}

const POINTS_DIR = ".noesis/points";

/** Read every point in .noesis/points/<point-id>.json. */
export async function loadPoints(vault: Vault): Promise<Point[]> {
  const points: Point[] = [];

  for (const entry of await vault.list(POINTS_DIR)) {
    if (entry.kind !== "file" || !entry.name.endsWith(".json")) {
      continue;
    }
    const path = `${POINTS_DIR}/${entry.name}`;
    const file = await vault.read(path);
    if (!file) {
      continue;
    }

    let value: unknown;
    try {
      value = JSON.parse(new TextDecoder().decode(file.bytes));
    } catch {
      throw new Error(`Invalid point JSON at ${path}`);
    }

    const { id, title } = (value ?? {}) as { id?: unknown; title?: unknown };
    if (typeof title !== "string" || `${String(id)}.json` !== entry.name) {
      throw new Error(
        `Invalid point at ${path}: needs "title", and "id" equal to the file name`,
      );
    }
    points.push({ id: String(id), title });
  }

  return points;
}
