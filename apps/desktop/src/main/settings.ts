import { app } from "electron";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface Settings {
  lastWorkspace?: string;
  /** Names this computer's evidence file, so synced folders never collide. */
  deviceId?: string;
  /** What the learner wants the tutor to do in every chat. */
  globalPrompt?: string;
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

/** Throws when the settings cannot be written. */
export function writeSettings(changes: Settings): void {
  mkdirSync(app.getPath("userData"), { recursive: true });
  // A crash halfway must not lose the settings that were there.
  const next = `${settingsPath()}.tmp`;
  writeFileSync(next, JSON.stringify({ ...loadSettings(), ...changes }, null, 2));
  renameSync(next, settingsPath());
}

export function saveSettings(changes: Settings): void {
  try {
    writeSettings(changes);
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
