import firebaseConfig from "./firebase-config.json";
import { initializeApp } from "firebase/app";
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { isNativeApp } from "./native";
import { keychainPersistence } from "./keychainPersistence";
import {
  connectAuthEmulator, getAuth, initializeAuth, indexedDBLocalPersistence,
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type User
} from "firebase/auth";

const useEmulators = import.meta.env.VITE_USE_EMULATORS === "true" &&
  ["localhost", "127.0.0.1"].includes(location.hostname);
export const app = initializeApp(useEmulators
  ? { ...firebaseConfig, projectId: "demo-tweettweetgolf-invitational", apiKey: "demo-key", authDomain: "localhost" }
  : firebaseConfig);

// In the native app, getAuth() can stall on iOS's WebView because it loads the
// popup/redirect helper iframe; email/password sign-in doesn't need it.
// The session lives in the iOS Keychain so it survives iOS purging WebView
// storage (players stay signed in until they sign out). IndexedDB is listed
// second only so existing sessions migrate into the Keychain on first launch.
export const auth = isNativeApp()
  ? initializeAuth(app, { persistence: [keychainPersistence, indexedDBLocalPersistence] })
  : getAuth(app);
export const functions = getFunctions(app);

// Initialize Firestore with modern persistence API
// - persistentLocalCache: Enables IndexedDB persistence for offline support
// - persistentMultipleTabManager: Allows multiple tabs to share the same cache
// This is critical for golf courses with spotty cell coverage
// - experimentalAutoDetectLongPolling: on flaky networks/proxies/WebViews the
//   streaming WebChannel can stall, delaying the first connection (and the
//   first snapshot) after a hard reload — which is what leaves pages spinning.
//   Auto-detect falls back to long-polling when streaming is blocked, so the
//   connection establishes far more reliably on spotty coverage.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager()
  }),
  experimentalAutoDetectLongPolling: true,
});

if (useEmulators) {
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}

// Export auth utilities for use in AuthContext
export {
  setPersistence,
  browserLocalPersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  type User
};