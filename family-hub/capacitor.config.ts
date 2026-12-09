import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Android wrapper for wall tablets. The app loads your Family Hub server (set
 * CAP_SERVER_URL to its HTTPS address before `pnpm android:sync`); the native
 * FamilyHubDevice plugin adds volume, brightness, wake, kiosk and speech control.
 * See KIOSK_SETUP.md → Android app.
 */
const serverUrl = process.env.CAP_SERVER_URL;
if (serverUrl && !/^https:\/\//.test(serverUrl) && !/^http:\/\/(10\.|192\.168\.|127\.0\.0\.1|localhost)/.test(serverUrl)) {
  throw new Error("CAP_SERVER_URL must be https:// (or a private LAN address while testing)");
}

const config: CapacitorConfig = {
  appId: "app.familyhub.display",
  appName: "Family Hub",
  webDir: "capacitor-shell",
  server: serverUrl ? { url: serverUrl, cleartext: serverUrl.startsWith("http://"), errorPath: "index.html" } : undefined,
  android: { allowMixedContent: false, captureInput: true, webContentsDebuggingEnabled: false },
};

export default config;
