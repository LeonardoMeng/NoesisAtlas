import { app, BrowserWindow, dialog, ipcMain, protocol } from "electron";
import { resolve } from "node:path";
import { keymapWithDefaults, type Keymap } from "@noesis/ui/shared/commands";
import { DEFAULT_LOCALE, translate, type Locale } from "@noesis/ui/shared/i18n/index";
import { IMAGE_SCHEME } from "../bridge";
import { serveImage } from "./images";
import { buildMenu } from "./menu";
import { loadSettings, saveSettings } from "./settings";
import { createMainWindow } from "./window";
import { openWorkspace, type OpenWorkspace } from "./workspace";

let window: BrowserWindow | null = null;
let workspace: OpenWorkspace | null = null;
let keymap: Keymap = keymapWithDefaults(null);
let locale: Locale = DEFAULT_LOCALE;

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

function setWorkspace(path: string): boolean {
  const next = openWorkspace(path, () => send("notes:changed"));
  if (!next) {
    return false;
  }
  workspace?.close();
  workspace = next;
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

// There are no write channels: this version cannot change a note.
function registerIpc(): void {
  ipcMain.handle("workspace:current", () => workspace?.info ?? null);
  ipcMain.handle("workspace:choose", chooseWorkspace);
  ipcMain.handle("notes:list", () => requireNotes().list());
  ipcMain.handle("notes:read", (_event, relPath: string) => requireNotes().read(relPath));
  ipcMain.handle("notes:search", (_event, query: string) => requireNotes().search(query));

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
