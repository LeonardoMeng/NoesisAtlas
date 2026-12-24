import { mountApp } from "@noesis/ui";
import type { NoesisBridge } from "../bridge";

declare global {
  interface Window {
    noesis: NoesisBridge;
  }
}

mountApp(window.noesis.documents, window.noesis.shell);
