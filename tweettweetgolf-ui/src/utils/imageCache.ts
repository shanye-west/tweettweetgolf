import { CapacitorHttp } from "@capacitor/core";
import { isNativeApp } from "../native";

/**
 * Offline cache for remote images (team / tournament logos in Firebase
 * Storage) in the iOS app.
 *
 * The PWA's service worker keeps these (Workbox CacheFirst, vite.config.ts),
 * but the iOS app runs without a service worker, so logos went blank with no
 * signal. Here each image is downloaded once through native HTTP (no CORS
 * limits on the Storage bucket), kept as a Blob in IndexedDB, and served back
 * as an object URL.
 *
 * Storage download URLs carry a token and change when the file is replaced,
 * so a URL's bytes never go stale; unused entries just age out.
 */

const DB_NAME = "ttg-image-cache";
const STORE = "images";
const MAX_AGE_MS = 120 * 24 * 60 * 60 * 1000; // drop entries unused for ~4 months

interface Entry {
  url: string;
  blob: Blob;
  savedAt: number;
}

/** Only Firebase Storage images, only inside the native app. */
export function isCacheableImage(url: string | undefined): url is string {
  return isNativeApp() && !!url && /^https:\/\/firebasestorage\.googleapis\.com\//i.test(url);
}

let dbPromise: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "url" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.then(pruneOld, () => { dbPromise = null; });
  }
  return dbPromise;
}

function idbGet(db: IDBDatabase, url: string): Promise<Entry | undefined> {
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(url);
    req.onsuccess = () => resolve(req.result as Entry | undefined);
    req.onerror = () => reject(req.error);
  });
}

function idbPut(db: IDBDatabase, entry: Entry): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function pruneOld(db: IDBDatabase): void {
  try {
    const cutoff = Date.now() - MAX_AGE_MS;
    const cursorReq = db.transaction(STORE, "readwrite").objectStore(STORE).openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      if ((cursor.value as Entry).savedAt < cutoff) cursor.delete();
      cursor.continue();
    };
  } catch { /* best-effort housekeeping */ }
}

function base64ToBlob(base64: string, type: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

async function download(url: string): Promise<Blob> {
  const res = await CapacitorHttp.get({ url, responseType: "blob" });
  if (res.status < 200 || res.status >= 300) throw new Error(`image fetch ${res.status}`);
  const type =
    Object.entries(res.headers ?? {}).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "image/png";
  // Native HTTP hands binary bodies back as base64.
  return typeof res.data === "string" ? base64ToBlob(res.data, type) : (res.data as Blob);
}

/** One object URL per image for the session, shared by every <img> showing it. */
const objectUrls = new Map<string, Promise<string>>();

/**
 * Resolve a cacheable image URL to a local object URL: from IndexedDB when
 * saved, otherwise downloaded and saved. Rejects when it's neither cached nor
 * reachable — the caller then falls back to the plain URL.
 */
export function getCachedImageUrl(url: string): Promise<string> {
  let p = objectUrls.get(url);
  if (!p) {
    p = (async () => {
      const db = await openDb().catch(() => null);
      const hit = db ? await idbGet(db, url).catch(() => undefined) : undefined;
      if (hit) {
        // Still in use: refresh its age (at most weekly) so pruning skips it.
        if (db && Date.now() - hit.savedAt > 7 * 24 * 60 * 60 * 1000) {
          void idbPut(db, { ...hit, savedAt: Date.now() }).catch(() => {});
        }
        return URL.createObjectURL(hit.blob);
      }
      const blob = await download(url);
      if (db) await idbPut(db, { url, blob, savedAt: Date.now() }).catch(() => {});
      return URL.createObjectURL(blob);
    })();
    // A failure shouldn't stick for the whole session (e.g. offline at boot).
    p.catch(() => objectUrls.delete(url));
    objectUrls.set(url, p);
  }
  return p;
}
