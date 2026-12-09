/**
 * Face ID / Touch ID sign-in for the native iOS app.
 *
 * After a password sign-in the player can opt in. Their email and password
 * are then saved in the iOS Keychain, and later sign-ins (after signing out,
 * or on a new session) are one Face ID / Touch ID check instead of typing.
 * Nothing here runs in the PWA.
 */
import { BiometryType, NativeBiometric } from "@capgo/capacitor-native-biometric";
import { isNativeApp } from "./native";

const LOGIN_SERVER = "com.tweettweetgolf.login";
/** Set when the player says "not now" to the offer, so we don't keep asking. */
const OFFER_DECLINED_KEY = "tweettweetgolf:biometric-offer-declined";

export type BiometryLabel = "Face ID" | "Touch ID";

/** "Face ID" / "Touch ID" when the device can use it, else null. */
export async function biometryLabel(): Promise<BiometryLabel | null> {
  if (!isNativeApp()) return null;
  try {
    const r = await NativeBiometric.isAvailable();
    if (!r.isAvailable) return null;
    return r.biometryType === BiometryType.TOUCH_ID ? "Touch ID" : "Face ID";
  } catch {
    return null;
  }
}

export async function hasSavedLogin(): Promise<boolean> {
  if (!isNativeApp()) return false;
  try {
    return (await NativeBiometric.isCredentialsSaved({ server: LOGIN_SERVER })).isSaved;
  } catch {
    return false;
  }
}

export async function saveLogin(email: string, password: string): Promise<void> {
  await NativeBiometric.setCredentials({ server: LOGIN_SERVER, username: email, password });
  clearOfferDeclined();
}

export async function forgetLogin(): Promise<void> {
  try {
    await NativeBiometric.deleteCredentials({ server: LOGIN_SERVER });
  } catch {
    /* nothing saved */
  }
}

/**
 * Ask for Face ID / Touch ID, then return the saved login. Returns null when
 * the player cancels or the check fails, so callers just fall back to the form.
 */
export async function unlockSavedLogin(label: BiometryLabel): Promise<{ email: string; password: string } | null> {
  try {
    await NativeBiometric.verifyIdentity({ reason: `Sign in to Tweet Tweet Golf with ${label}`, title: "Sign in" });
    const { username, password } = await NativeBiometric.getCredentials({ server: LOGIN_SERVER });
    return username && password ? { email: username, password } : null;
  } catch {
    return null;
  }
}

export function offerDeclined(): boolean {
  try {
    return localStorage.getItem(OFFER_DECLINED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setOfferDeclined(): void {
  try {
    localStorage.setItem(OFFER_DECLINED_KEY, "1");
  } catch {
    /* best-effort */
  }
}

function clearOfferDeclined(): void {
  try {
    localStorage.removeItem(OFFER_DECLINED_KEY);
  } catch {
    /* best-effort */
  }
}
