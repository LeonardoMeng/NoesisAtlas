import { BrowserWindow, shell } from "electron";
import { join } from "node:path";

export function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1470,
    height: 980,
    minWidth: 744,
    minHeight: 480,
    show: false,
    // The sidebar's colour, so there is no white flash while the page loads.
    backgroundColor: "#FAF8F6",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 13, y: 14 },
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.once("ready-to-show", () => window.show());

  // Full screen hides the traffic lights, so the title bar takes their space.
  const sendFullscreen = () =>
    window.webContents.send("shell:fullscreen", window.isFullScreen());
  window.on("enter-full-screen", sendFullscreen);
  window.on("leave-full-screen", sendFullscreen);

  // Links open in the browser; the window itself only ever shows the UI.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());

  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (devUrl) {
    void window.loadURL(devUrl);
  } else {
    void window.loadFile(join(import.meta.dirname, "../renderer/index.html"));
  }
  return window;
}
