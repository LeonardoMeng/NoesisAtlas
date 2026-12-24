import { watch } from "node:fs";

const QUIET_MS = 180;

/** Hidden files (.git, .DS_Store) and half-written temporary files. */
function isNoise(path: string): boolean {
  return (
    path.split(/[\\/]/).some((part) => part.startsWith(".")) ||
    /\.tmp(-\d+-\d+)?$/.test(path)
  );
}

/** Calls back once a burst of changes under `root` has settled. */
export function watchFolder(root: string, onChange: () => void): () => void {
  let timer: NodeJS.Timeout | undefined;
  const watcher = watch(root, { recursive: true }, (_event, path) => {
    if (path !== null && isNoise(path)) {
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(onChange, QUIET_MS);
  });
  watcher.on("error", (error) => {
    console.error("[watch]", error);
  });
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}
