import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { isNativeApp } from "../native";

/**
 * Haptic feedback. The iOS app uses the Taptic Engine via @capacitor/haptics;
 * browsers fall back to navigator.vibrate (Android only — iOS Safari has none).
 * Fire-and-forget: haptics must never throw into UI code.
 */
function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch { /* unsupported */ }
}

/** Light tick — score selected, value saved, pull-to-refresh armed. */
export function hapticTap(): void {
  if (isNativeApp()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  else vibrate(10);
}

/** Firmer bump — a decisive moment, e.g. the team flip landing. */
export function hapticBump(): void {
  if (isNativeApp()) void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
  else vibrate(20);
}

/** Error buzz — a save failed. */
export function hapticError(): void {
  if (isNativeApp()) void Haptics.notification({ type: NotificationType.Error }).catch(() => {});
  else vibrate([40, 30, 40]);
}

/** Success pattern — something big landed, e.g. a draft locked in. */
export function hapticSuccess(): void {
  if (isNativeApp()) void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
  else vibrate([30, 40, 30]);
}
