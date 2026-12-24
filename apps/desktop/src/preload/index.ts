import { contextBridge, ipcRenderer } from "electron";
import type { ChatUpdate } from "@noesis/ui/chat/client";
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
  chat: {
    model: () => ipcRenderer.invoke("chat:model"),
    list: () => ipcRenderer.invoke("chat:list"),
    open: (chatId) => ipcRenderer.invoke("chat:open", chatId),
    send: (chatId, text) => ipcRenderer.invoke("chat:send", chatId, text),
    stop: () => ipcRenderer.invoke("chat:stop"),
    decideEdit: (id, accepted) => ipcRenderer.invoke("chat:decideEdit", id, accepted),
    subscribe: (callback) =>
      subscribe<{ chatId: string; update: ChatUpdate }>("chat:update", ({ chatId, update }) =>
        callback(chatId, update),
      ),
    globalPrompt: {
      load: () => ipcRenderer.invoke("globalPrompt:load"),
      save: (text) => ipcRenderer.invoke("globalPrompt:save", text),
    },
    points: {
      list: () => ipcRenderer.invoke("points:list"),
      mastery: () => ipcRenderer.invoke("points:mastery"),
      create: (title) => ipcRenderer.invoke("points:create", title),
    },
    evidence: {
      history: () => ipcRenderer.invoke("evidence:history"),
      retract: (args) => ipcRenderer.invoke("evidence:retract", args),
    },
  },
  shell: {
    setKeymap: (keymap) => ipcRenderer.send("shell:keymap", keymap),
    setLocale: (locale) => ipcRenderer.send("shell:locale", locale),
    onLocale: (callback) => subscribe("shell:locale", callback),
    onFullscreen: (callback) => subscribe("shell:fullscreen", callback),
    onCommand: (callback) => subscribe("shell:command", callback),
  },
};

contextBridge.exposeInMainWorld("noesis", bridge);
