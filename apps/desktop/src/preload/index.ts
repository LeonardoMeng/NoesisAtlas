import { contextBridge, ipcRenderer } from "electron";
import { readOnlyClient } from "@noesis/ui/read-only";
import { imageUrl, type NoesisBridge } from "../bridge";

function subscribe<T>(channel: string, callback: (value: T) => void): () => void {
  const listener = (_event: unknown, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const bridge: NoesisBridge = {
  documents: readOnlyClient({
    workspace: () => ipcRenderer.invoke("workspace:current"),
    chooseWorkspace: () => ipcRenderer.invoke("workspace:choose"),
    watch: (callback) => subscribe<void>("notes:changed", () => callback()),
    list: () => ipcRenderer.invoke("notes:list"),
    read: (relPath) => ipcRenderer.invoke("notes:read", relPath),
    search: (query) => ipcRenderer.invoke("notes:search", query),
    imageUrl,
  }),
  shell: {
    setKeymap: (keymap) => ipcRenderer.send("shell:keymap", keymap),
    setLocale: (locale) => ipcRenderer.send("shell:locale", locale),
    onLocale: (callback) => subscribe("shell:locale", callback),
    onFullscreen: (callback) => subscribe("shell:fullscreen", callback),
    onCommand: (callback) => subscribe("shell:command", callback),
  },
};

contextBridge.exposeInMainWorld("noesis", bridge);
