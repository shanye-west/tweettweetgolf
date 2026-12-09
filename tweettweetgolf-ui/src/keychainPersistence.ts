/**
 * Firebase Auth persistence backed by the iOS Keychain (native app only).
 *
 * By default the JS SDK keeps the signed-in user, including the long-lived
 * refresh token, in the WebView's IndexedDB. iOS treats that as website data
 * and can purge it, which shows up as players being "randomly" signed out. The
 * Keychain is never purged by iOS, so a session stored here lasts until the
 * player signs out (or deletes the app).
 *
 * This follows the same shape the SDK uses for its own React Native
 * persistence (`getReactNativePersistence`): a class with a static `type` and
 * async _get/_set/_remove. It is listed FIRST in initializeAuth's persistence
 * array with `_shouldAllowMigration`, so a player already signed in through
 * IndexedDB is moved into the Keychain on the next launch without re-entering
 * a password.
 *
 * Storage goes through the biometric plugin's Keychain helpers (internet
 * password items keyed by "server"), which do NOT prompt for Face ID. Face ID
 * only guards the separate saved-password item; see biometrics.ts.
 */
import { NativeBiometric } from "@capgo/capacitor-native-biometric";
import type { Persistence } from "firebase/auth";
import { isNativeApp } from "./native";

const SERVER_PREFIX = "com.tweettweetgolf.auth:";
const ACCOUNT = "firebase";

class KeychainPersistence {
  static type = "LOCAL" as const;
  readonly type = "LOCAL" as const;
  readonly _shouldAllowMigration = true;

  async _isAvailable(): Promise<boolean> {
    return isNativeApp();
  }

  async _set(key: string, value: unknown): Promise<void> {
    await NativeBiometric.setCredentials({
      server: SERVER_PREFIX + key,
      username: ACCOUNT,
      password: JSON.stringify(value),
    });
  }

  async _get(key: string): Promise<unknown> {
    try {
      const { password } = await NativeBiometric.getCredentials({ server: SERVER_PREFIX + key });
      return password ? JSON.parse(password) : null;
    } catch {
      // Missing item (never signed in, or signed out) rejects; that's "no user".
      return null;
    }
  }

  async _remove(key: string): Promise<void> {
    try {
      await NativeBiometric.deleteCredentials({ server: SERVER_PREFIX + key });
    } catch {
      /* already gone */
    }
  }

  // Cross-tab change events don't exist in a single native WebView.
  _addListener(): void {}
  _removeListener(): void {}
}

export const keychainPersistence = KeychainPersistence as unknown as Persistence;
