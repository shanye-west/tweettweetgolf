import { App } from "@capacitor/app";
import { isNativeApp } from "./native";

/**
 * Universal links: a tweettweetgolfapp.web.app / .firebaseapp.com link tapped
 * in Messages, Mail, etc. opens the iOS app (entitlement in App.entitlements,
 * verified by public/apple-app-site-association) — this routes it to the page.
 */

/** Hosts the app claims; anything else is ignored. */
const APP_HOSTS = new Set(["tweettweetgolfapp.web.app", "tweettweetgolfapp.firebaseapp.com"]);

/** In-app path for a claimed link, or null. Firebase Auth handlers (/__/) never route. */
function toAppPath(url: string): string | null {
  try {
    const u = new URL(url);
    if (!APP_HOSTS.has(u.hostname) || u.pathname.startsWith("/__/")) return null;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}

/** Call once at startup with the router's navigate. */
export function listenForAppLinks(navigate: (path: string) => void): void {
  if (!isNativeApp()) return;

  // A cold launch can deliver the link both as the launch URL and as an
  // appUrlOpen event; only act on it once.
  let lastUrl = "";
  let lastAt = 0;
  const open = (url: string | undefined) => {
    if (!url) return;
    const path = toAppPath(url);
    if (!path) return;
    const now = Date.now();
    if (url === lastUrl && now - lastAt < 2000) return;
    lastUrl = url;
    lastAt = now;
    navigate(path);
  };

  void App.addListener("appUrlOpen", (event) => open(event.url));
  // Cold start: the link arrived before this listener existed.
  void App.getLaunchUrl()
    .then((launch) => open(launch?.url))
    .catch(() => {});
}
