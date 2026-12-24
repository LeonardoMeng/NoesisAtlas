import { extname } from "node:path";
import type { Vault } from "@noesis/core";

const MIME_TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** Answers an image URL from the vault. Only images; the vault rejects outside paths. */
export async function serveImage(
  vault: Pick<Vault, "read"> | undefined,
  url: string,
): Promise<Response> {
  const notFound = new Response(null, { status: 404 });
  try {
    const path = decodeURIComponent(new URL(url).pathname).slice(1);
    const type = MIME_TYPES[extname(path).toLowerCase()];
    const file = type && (await vault?.read(path));
    if (!file) {
      return notFound;
    }
    return new Response(Buffer.from(file.bytes), {
      headers: { "content-type": type, "cache-control": "no-cache" },
    });
  } catch {
    return notFound;
  }
}
