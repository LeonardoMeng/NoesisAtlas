import { app, Menu, type MenuItemConstructorOptions } from "electron";
import { availableCommands, type Keymap } from "@noesis/ui/shared/commands";
import {
  LOCALES,
  translate,
  type Locale,
  type MessageKey,
} from "@noesis/ui/shared/i18n/index";

export interface MenuOptions {
  keymap: Keymap;
  locale: Locale;
  onCommand: (id: string) => void;
  onLocale: (locale: Locale) => void;
}

/**
 * The native menu. It shows shortcuts but does not register them: the UI owns
 * key handling, so rebinding a shortcut there is enough.
 */
export function buildMenu({ keymap, locale, onCommand, onLocale }: MenuOptions): void {
  const t = (key: MessageKey) => translate(locale, key);
  const commands = availableCommands(true);

  const command = (id: string): MenuItemConstructorOptions[] =>
    commands
      .filter((definition) => definition.id === id)
      .map((definition) => ({
        label: t(definition.labelKey),
        accelerator: keymap[id] || undefined,
        registerAccelerator: false,
        click: () => onCommand(id),
      }));

  const separator: MenuItemConstructorOptions = { type: "separator" };

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: "about", label: translate(locale, "native.about", { name: app.name }) },
          separator,
          ...command("settings"),
          separator,
          { role: "hide", label: t("native.hide") },
          { role: "hideOthers", label: t("native.hideOthers") },
          { role: "unhide", label: t("native.unhide") },
          separator,
          { role: "quit", label: t("native.quit") },
        ],
      },
      {
        label: t("native.file"),
        submenu: [
          ...command("open-workspace"),
          separator,
          ...command("close-tab"),
          // Cmd+W closes a tab, so closing the window needs its own shortcut.
          { role: "close", label: t("native.closeWindow"), accelerator: "CmdOrCtrl+Shift+W" },
        ],
      },
      { role: "editMenu", label: t("native.edit") },
      {
        label: t("native.view"),
        submenu: [
          ...command("search"),
          separator,
          ...command("toggle-sidebar"),
          ...command("toggle-outline"),
          ...command("toggle-rail"),
          separator,
          {
            label: t("native.language"),
            submenu: LOCALES.map(({ id, label }) => ({
              label,
              type: "radio",
              checked: id === locale,
              click: () => onLocale(id),
            })),
          },
          separator,
          { role: "resetZoom", label: t("native.actualSize") },
          { role: "zoomIn", label: t("native.zoomIn") },
          { role: "zoomOut", label: t("native.zoomOut") },
          separator,
          { role: "togglefullscreen", label: t("native.fullscreen") },
        ],
      },
      { role: "windowMenu", label: t("native.window") },
    ]),
  );
}
