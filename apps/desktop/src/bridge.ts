import type { ChatClient } from "@noesis/ui/chat/client";
import type { DesktopShell } from "@noesis/ui/desktop-shell";
import type { DocumentClient } from "@noesis/ui/documents";

/** What the preload script puts on `window.noesis`. */
export interface NoesisBridge {
  documents: DocumentClient;
  chat: ChatClient;
  shell: DesktopShell;
}

export const IMAGE_SCHEME = "noesis-asset";

export function imageUrl(relPath: string): string {
  // The path may already be percent-encoded in the Markdown.
  let path = relPath;
  try {
    path = decodeURIComponent(relPath);
  } catch {
    // A plain name that contains "%".
  }
  return `${IMAGE_SCHEME}://vault/${path.split("/").map(encodeURIComponent).join("/")}`;
}
