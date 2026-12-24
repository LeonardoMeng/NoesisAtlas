import { app, BrowserWindow, dialog, ipcMain, protocol } from "electron";
import { resolve } from "node:path";
import type { RetractArgs } from "@noesis/core";
import { keymapWithDefaults, type Keymap } from "@noesis/ui/shared/commands";
import { DEFAULT_LOCALE, translate, type Locale } from "@noesis/ui/shared/i18n/index";
import { IMAGE_SCHEME } from "../bridge";
import { Chat } from "./chat";
import { serveImage } from "./images";
import { buildMenu } from "./menu";
import { modelFromEnv } from "./model";
import { deviceId, loadSettings, saveSettings, writeSettings } from "./settings";
import { createMainWindow } from "./window";
import { openWorkspace, type OpenWorkspace } from "./workspace";

let window: BrowserWindow | null = null;
let workspace: OpenWorkspace | null = null;
let chat: Chat | null = null;
let keymap: Keymap = keymapWithDefaults(null);
let locale: Locale = DEFAULT_LOCALE;
const model = modelFromEnv(process.env);

function send(channel: string, value?: unknown): void {
  window?.webContents.send(channel, value);
}

function openWindow(): void {
  const opened = createMainWindow();
  opened.on("closed", () => {
    if (window === opened) {
      window = null;
    }
  });
  window = opened;
}

function globalPrompt(): string {
  return loadSettings().globalPrompt ?? "";
}

function setWorkspace(path: string): boolean {
  const next = openWorkspace(path, () => send("notes:changed"));
  if (!next) {
    return false;
  }
  chat?.stop();
  workspace?.close();
  workspace = next;
  chat = new Chat({
    vault: next.vault,
    notes: next.notes,
    model,
    deviceId: deviceId(),
    language: () => locale,
    globalPrompt,
    onUpdate: (chatId, update) => send("chat:update", { chatId, update }),
  });
  return true;
}

/** NOESIS_VAULT wins; otherwise the folder that was open last time. */
function openInitialWorkspace(): void {
  const explicit = process.env["NOESIS_VAULT"];
  const path = explicit
    ? resolve(process.env["INIT_CWD"] ?? process.cwd(), explicit)
    : loadSettings().lastWorkspace;
  if (path && !setWorkspace(path)) {
    console.error(`[workspace] not a folder: ${path}`);
  }
}

async function chooseWorkspace(): Promise<OpenWorkspace["info"] | null> {
  if (!window) {
    return null;
  }
  const { filePaths } = await dialog.showOpenDialog(window, {
    title: translate(locale, "native.openDialogTitle"),
    defaultPath: workspace?.info.root,
    properties: ["openDirectory"],
  });
  const path = filePaths[0];
  if (!path || !setWorkspace(path)) {
    return null;
  }
  saveSettings({ lastWorkspace: path });
  return workspace?.info ?? null;
}

function requireNotes(): OpenWorkspace["notes"] {
  if (!workspace) {
    throw new Error("No workspace is open");
  }
  return workspace.notes;
}

function requireChat(): Chat {
  if (!chat) {
    throw new Error("No workspace is open");
  }
  return chat;
}

// Only chat:decideEdit can change a note: it accepts the edit shown to the learner.
// Everything else chat writes is its own records, under `.noesis`.
function registerIpc(): void {
  ipcMain.handle("workspace:current", () => workspace?.info ?? null);
  ipcMain.handle("workspace:choose", chooseWorkspace);
  ipcMain.handle("notes:list", () => requireNotes().list());
  ipcMain.handle("notes:read", (_event, relPath: string) => requireNotes().read(relPath));
  ipcMain.handle("notes:search", (_event, query: string) => requireNotes().search(query));

  ipcMain.handle("chat:model", () => model?.name ?? null);
  ipcMain.handle("chat:list", () => chat?.list() ?? []);
  ipcMain.handle("chat:open", (_event, chatId: string) => requireChat().open(chatId));
  ipcMain.handle("chat:send", (_event, chatId: string, text: string) =>
    requireChat().send(chatId, text),
  );
  ipcMain.handle("chat:stop", () => chat?.stop());
  ipcMain.handle("chat:decideEdit", (_event, id: string, accepted: boolean) =>
    chat?.decideEdit(id, accepted === true),
  );
  ipcMain.handle("globalPrompt:load", globalPrompt);
  ipcMain.handle("globalPrompt:save", (_event, text: string) =>
    writeSettings({ globalPrompt: String(text) }),
  );
  ipcMain.handle("points:list", () => chat?.points() ?? []);
  ipcMain.handle("points:mastery", () => chat?.mastery() ?? []);
  ipcMain.handle("points:create", (_event, title: string) => requireChat().createPoint(title));

  ipcMain.handle("evidence:history", () => chat?.history() ?? { records: [], retractions: [] });
  ipcMain.handle("evidence:retract", (_event, args: RetractArgs) => requireChat().retract(args));

  ipcMain.on("shell:keymap", (_event, next: Keymap) => {
    keymap = next;
    updateMenu();
  });
  ipcMain.on("shell:locale", (_event, next: Locale) => {
    locale = next;
    updateMenu();
  });
}

function updateMenu(): void {
  buildMenu({
    keymap,
    locale,
    onCommand: (id) => send("shell:command", id),
    onLocale: (next) => send("shell:locale", next),
  });
}

function start(): void {
  protocol.handle(IMAGE_SCHEME, (request) => serveImage(workspace?.vault, request.url));
  registerIpc();
  updateMenu();
  openInitialWorkspace();
  openWindow();
}

protocol.registerSchemesAsPrivileged([
  { scheme: IMAGE_SCHEME, privileges: { standard: true, secure: true } },
]);

if (app.requestSingleInstanceLock()) {
  app.on("second-instance", () => {
    if (window?.isMinimized()) {
      window.restore();
    }
    window?.focus();
  });
  app.on("activate", () => {
    if (!window) {
      openWindow();
    }
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
  void app.whenReady().then(start);
} else {
  app.quit();
}
