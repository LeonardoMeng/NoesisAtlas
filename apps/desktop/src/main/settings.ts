import { app } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Settings {
  lastWorkspace?: string;
}

// In the app's own data folder, never inside the notes.
const settingsPath = (): string => join(app.getPath("userData"), "settings.json");

export function loadSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath(), "utf8")) as Settings;
  } catch {
    return {};
  }
}

export function saveSettings(settings: Settings): void {
  try {
    mkdirSync(app.getPath("userData"), { recursive: true });
    writeFileSync(settingsPath(), JSON.stringify(settings, null, 2));
  } catch (error) {
    // Not remembering the folder must not stop it from opening.
    console.error("[settings]", error);
  }
}
