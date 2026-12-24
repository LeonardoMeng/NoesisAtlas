import { app } from "electron";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Settings {
  lastWorkspace?: string;
  /** Names this computer's evidence file, so synced folders never collide. */
  deviceId?: string;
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

export function saveSettings(changes: Settings): void {
  try {
    mkdirSync(app.getPath("userData"), { recursive: true });
    writeFileSync(settingsPath(), JSON.stringify({ ...loadSettings(), ...changes }, null, 2));
  } catch (error) {
    // Losing a setting must not stop the app.
    console.error("[settings]", error);
  }
}

export function deviceId(): string {
  const known = process.env["NOESIS_DEVICE"] ?? loadSettings().deviceId;
  if (known) {
    return known;
  }
  const id = `desktop-${randomUUID().slice(0, 8)}`;
  saveSettings({ deviceId: id });
  return id;
}
