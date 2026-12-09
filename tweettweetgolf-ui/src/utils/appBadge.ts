import { Badge } from "@capawesome/capacitor-badge";
import { isNativeApp } from "../native";

/**
 * Best-effort unread count on the app icon.
 *
 * - iOS app: the native badge plugin shows the real count. WKWebView has no
 *   navigator.setAppBadge, so the web API did nothing there.
 * - PWA: the Badging API (a dot on installed PWAs); unsupported browsers do nothing.
 */
export async function syncAppBadge(unreadCount: number): Promise<void> {
  try {
    if (isNativeApp()) {
      if (unreadCount > 0) await Badge.set({ count: unreadCount });
      else await Badge.clear();
      return;
    }
    if (unreadCount > 0) await navigator.setAppBadge?.();
    else await navigator.clearAppBadge?.();
  } catch { /* Badge permission/support must never interrupt the app. */ }
}
