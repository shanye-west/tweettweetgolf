/**
 * Web-push fan-out for the Tweet Tweet Golf app.
 *
 * `notify()` does two things for a set of recipient players:
 *   1. Writes a per-recipient in-app notification doc under
 *      players/{playerId}/notifications/{id} — this drives the notification bell
 *      + unread nav badges (read directly by the client; see firestore.rules).
 *   2. Sends a web push (FCM) to each of the recipients' registered devices and
 *      prunes any tokens FCM reports as dead.
 *
 * It is intentionally BEST-EFFORT: callers wrap it in try/catch so a messaging
 * failure can never fail the underlying comment/bet write. The recipient
 * resolution and dead-token detection are factored into the pure helpers
 * `resolveCommentRecipients` / `tokensToPrune` so they're unit-testable without
 * the emulator (see messaging/notify.test.ts).
 */

import { getFirestore, FieldValue, FieldPath, Timestamp } from "firebase-admin/firestore";
import { getMessaging, type Message } from "firebase-admin/messaging";
import type { NotificationCategory } from "../types.js";

/** Per-player opt-out map: category -> whether the player wants it. */
export type NotificationPrefs = Partial<Record<NotificationCategory, boolean>>;

/**
 * Per-category default applied when a player has no explicit preference. This is
 * an opt-OUT model: a category is delivered unless the player set it to false,
 * so existing players keep getting chat/sportsbook with no migration. The lone
 * default-off category is `matchLeadChange` — with "all matches" scope it's the
 * one high-volume stream, so it ships opt-in (discoverable in the settings UI).
 */
export const DEFAULT_NOTIFICATION_PREFS: Record<NotificationCategory, boolean> = {
  chat: true,
  sportsbook: true,
  matchResult: true,
  matchLeadChange: false,
  tournament: true,
  roundInvite: true,
  roundFinal: true,
  friendRound: true,
  birdieAlert: true,
};

/** Whether a player should receive a given category (explicit pref else default). */
export function isCategoryEnabled(
  prefs: NotificationPrefs | undefined,
  category: NotificationCategory
): boolean {
  const v = prefs?.[category];
  return typeof v === "boolean" ? v : DEFAULT_NOTIFICATION_PREFS[category];
}

/** Pure: keep only the players whose preference allows this category. */
export function filterByPref(
  ids: string[],
  prefsById: Map<string, NotificationPrefs | undefined>,
  category: NotificationCategory
): string[] {
  return ids.filter((id) => isCategoryEnabled(prefsById.get(id), category));
}

function db() {
  return getFirestore();
}

/**
 * How long an in-app notification lives before Firestore auto-deletes it. Each
 * doc is stamped with `expireAt`; a TTL policy on the `notifications` collection
 * group (Firestore console → TTL) reaps expired docs server-side so history
 * self-cleans without any client/cron work. Players can still delete sooner from
 * the bell. Coarse cleanup only — TTL deletion can lag up to ~24h past expiry.
 */
const NOTIFICATION_TTL_DAYS = 30;

export interface NotifyPayload {
  category: NotificationCategory;
  title: string;
  body: string;
  /** App-relative deep link opened on tap, e.g. "/sportsbook" or "/match/abc". */
  link: string;
  /**
   * Id of the entity that spawned this notification (e.g. a comment id). When
   * set, it's stamped on every in-app history doc so the source's deletion can
   * find and remove them via `deleteNotificationsBySource` — keeping the bell in
   * sync when a message is deleted before it's read or expires. The web push
   * itself is fire-and-forget and isn't (can't be) recalled.
   */
  sourceId?: string;
}

/**
 * Pure: which players should receive a comment notification. The author is
 * always excluded and the list is deduped. Match-thread comments notify that
 * match's players; sportsbook-feed comments notify the whole tournament roster.
 */
export function resolveCommentRecipients(
  threadType: "match" | "sportsbook",
  authorId: string,
  matchParticipantIds: string[],
  tournamentParticipantIds: string[]
): string[] {
  const base = threadType === "match" ? matchParticipantIds : tournamentParticipantIds;
  return [...new Set(base)].filter((id) => !!id && id !== authorId);
}

/** FCM error codes that mean a token is permanently dead and should be deleted. */
const PRUNABLE_CODES = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
  "messaging/invalid-argument",
]);

/**
 * Pure: given a multicast response and the tokens it was sent to (same order),
 * return the tokens FCM rejected as permanently invalid.
 */
export function tokensToPrune(
  responses: ReadonlyArray<{ success: boolean; error?: { code?: string } }>,
  tokens: ReadonlyArray<string>
): string[] {
  const dead: string[] = [];
  responses.forEach((r, i) => {
    const code = r.error?.code;
    if (!r.success && code && PRUNABLE_CODES.has(code) && tokens[i]) {
      dead.push(tokens[i]);
    }
  });
  return dead;
}

/** A registered device and how to reach it. */
export interface DeviceToken {
  token: string;
  platform: "web" | "ios";
}

export interface PushContent {
  title: string;
  body: string;
  link: string;
  category: string;
}

/**
 * Pure: one FCM message per device.
 *
 * - PWA (web) devices get a DATA-ONLY message, which the service worker
 *   renders. A `notification` payload would be auto-shown by the SDK AND by
 *   our handler, so it would appear twice.
 * - Native iOS devices get a `notification` payload so iOS shows the alert
 *   itself (there's no service worker), plus the link in data for tap handling.
 */
export function buildPushMessages(devices: DeviceToken[], content: PushContent): Message[] {
  const data = { title: content.title, body: content.body, link: content.link, category: content.category };
  return devices.map(({ token, platform }) =>
    platform === "ios"
      ? {
        token,
        notification: { title: content.title, body: content.body },
        data: { link: content.link, category: content.category },
        apns: { payload: { aps: { sound: "default" } } },
      }
      : { token, data }
  );
}

/**
 * Send to devices (chunks of 500) and delete the tokens FCM says are dead.
 * Returns how many FCM accepted and the distinct error codes.
 */
export async function sendPush(
  devices: DeviceToken[],
  content: PushContent
): Promise<{ accepted: number; errors: string[]; pruned: number }> {
  let accepted = 0;
  const errors = new Set<string>();
  const dead: string[] = [];
  for (let i = 0; i < devices.length; i += 500) {
    const chunk = devices.slice(i, i + 500);
    const res = await getMessaging().sendEach(buildPushMessages(chunk, content));
    accepted += res.successCount;
    res.responses.forEach((r) => {
      if (!r.success) errors.add(r.error?.code ?? "messaging/unknown-error");
    });
    dead.push(...tokensToPrune(res.responses, chunk.map((d) => d.token)));
  }
  if (dead.length > 0) {
    const batch = db().batch();
    dead.forEach((tok) => batch.delete(db().collection("pushTokens").doc(tok)));
    await batch.commit();
  }
  return { accepted, errors: [...errors], pruned: dead.length };
}

/** Load every registered device for the given players (chunked `in` query). */
export async function loadTokensForPlayers(playerIds: string[]): Promise<DeviceToken[]> {
  const tokens: DeviceToken[] = [];
  for (let i = 0; i < playerIds.length; i += 30) {
    const chunk = playerIds.slice(i, i + 30);
    if (chunk.length === 0) continue;
    const snap = await db().collection("pushTokens").where("playerId", "in", chunk).get();
    snap.docs.forEach((d) => {
      const { token, platform } = d.data();
      if (typeof token === "string" && token) tokens.push({ token, platform: platform === "ios" ? "ios" : "web" });
    });
  }
  return tokens;
}

/**
 * Load each player's notificationPrefs (chunked documentId() `in` query — player
 * docs are keyed by player id). Absent doc / absent map => undefined, which
 * `filterByPref` treats as the per-category default. No index required.
 */
async function loadPrefsForPlayers(
  playerIds: string[]
): Promise<Map<string, NotificationPrefs | undefined>> {
  const out = new Map<string, NotificationPrefs | undefined>();
  for (let i = 0; i < playerIds.length; i += 30) {
    const chunk = playerIds.slice(i, i + 30);
    if (chunk.length === 0) continue;
    const snap = await db().collection("players").where(FieldPath.documentId(), "in", chunk).get();
    snap.docs.forEach((d) => out.set(d.id, d.data()?.notificationPrefs as NotificationPrefs | undefined));
  }
  return out;
}

/**
 * Fan out a notification to recipients: write in-app history + send web push.
 * Best-effort; resolves even if messaging fails (errors are logged, not thrown).
 */
export async function notify(recipientPlayerIds: string[], payload: NotifyPayload): Promise<void> {
  const recipients = [...new Set(recipientPlayerIds)].filter(Boolean);
  if (recipients.length === 0) return;

  // 0. Respect each recipient's per-category preference (opt-out model; a missing
  // pref falls back to DEFAULT_NOTIFICATION_PREFS). Suppressing a category drops
  // BOTH the in-app history doc and the web push, so the bell/badge honor the
  // choice too — not just the OS-level notification.
  const prefsById = await loadPrefsForPlayers(recipients);
  const eligible = filterByPref(recipients, prefsById, payload.category);
  if (eligible.length === 0) return;

  // 1. In-app notification history (bell + unread badges).
  const expireAt = Timestamp.fromMillis(Date.now() + NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const historyBatch = db().batch();
  for (const playerId of eligible) {
    const ref = db().collection("players").doc(playerId).collection("notifications").doc();
    historyBatch.set(ref, {
      id: ref.id,
      category: payload.category,
      title: payload.title,
      body: payload.body,
      link: payload.link,
      read: false,
      createdAt: FieldValue.serverTimestamp(),
      expireAt,
      ...(payload.sourceId ? { sourceId: payload.sourceId } : {}),
    });
  }
  await historyBatch.commit();

  // 2. Push to each registered device (see buildPushMessages for why web and
  // iOS payloads differ), then 3. prune tokens FCM reports as dead.
  const devices = await loadTokensForPlayers(eligible);
  if (devices.length === 0) return;
  await sendPush(devices, {
    title: payload.title,
    body: payload.body,
    link: payload.link,
    category: payload.category,
  });
}

/**
 * Delete every in-app notification that was spawned by a given source entity,
 * across all recipients. Used when the source (e.g. a comment) is deleted so the
 * bell/unread badge don't keep showing a message that no longer exists — even if
 * the recipient never opened it and it hasn't hit its TTL yet.
 *
 * Relies on a COLLECTION_GROUP single-field index on `notifications.sourceId`
 * (see firestore.indexes.json). Best-effort: callers wrap it in try/catch so a
 * cleanup failure can't fail the underlying delete.
 */
export async function deleteNotificationsBySource(sourceId: string): Promise<void> {
  if (!sourceId) return;
  const snap = await db().collectionGroup("notifications").where("sourceId", "==", sourceId).get();
  if (snap.empty) return;
  let batch = db().batch();
  let n = 0;
  for (const d of snap.docs) {
    batch.delete(d.ref);
    if (++n % 450 === 0) {
      await batch.commit();
      batch = db().batch();
    }
  }
  await batch.commit();
}
