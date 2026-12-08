/**
 * Self-service membership: any friend with the club invite code can create an
 * account and get a player doc, then keep their own name / handicap / GHIN up
 * to date. Admin-only helpers manage the invite code and bulk handicaps.
 *
 * The invite code lives in `config/club`, which has no security rule and is
 * therefore server-only (rules have no wildcard) — clients never see it.
 */

import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { checkRateLimit } from "../rateLimit.js";
import { requireAdmin, requirePlayer, setPlayerIdClaim } from "../helpers/adminAuth.js";
import {
  inviteCodeMatches,
  joinThrottleCheck,
  joinThrottleRecordFailure,
  type JoinThrottleState,
  nextFreeId,
  normalizeDisplayName,
  normalizeInviteCode,
  parseGhinNumber,
  parseHandicapIndex,
  playerIdBase,
} from "../helpers/members.js";

const db = () => getFirestore();
const clubRef = () => db().collection("config").doc("club");
// Server-only (no rule) club-wide counter of wrong invite codes.
const throttleRef = () => db().collection("config").doc("joinThrottle");

/**
 * Join the club: the signed-in account gets its own player doc.
 * Idempotent — an account that already has a player just gets its id back.
 *
 * Data: { inviteCode: string, displayName: string, handicapIndex?: number|null }
 */
export const joinClub = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Must be logged in");
  // Tight limit: this is the one callable a not-yet-member can reach, so it
  // is the brute-force surface for the invite code.
  const limit = checkRateLimit(uid, "joinClub", { maxCalls: 5, windowSeconds: 300 });
  if (!limit.allowed) {
    throw new HttpsError("resource-exhausted", "Too many attempts. Try again in a few minutes.");
  }

  const existing = await db().collection("players").where("authUid", "==", uid).limit(1).get();
  if (!existing.empty) {
    const playerId = existing.docs[0].id;
    await setPlayerIdClaim(uid, playerId);
    return { success: true, playerId, alreadyMember: true };
  }

  const displayName = normalizeDisplayName(request.data?.displayName);
  if (!displayName) throw new HttpsError("invalid-argument", "Enter your name (2-40 characters).");
  const rawIndex = request.data?.handicapIndex;
  const handicapIndex = rawIndex === undefined ? null : parseHandicapIndex(rawIndex);
  if (handicapIndex === undefined) {
    throw new HttpsError("invalid-argument", "Handicap index must be between +10 and 54.");
  }

  // Check the code inside a transaction with the club-wide throttle so that
  // concurrent guesses from many accounts/instances are all counted.
  const verdict = await db().runTransaction(async (tx) => {
    const [club, throttle] = await Promise.all([tx.get(clubRef()), tx.get(throttleRef())]);
    const state = throttle.data() as JoinThrottleState | undefined;
    const now = Date.now();
    const gate = joinThrottleCheck(state, now);
    if (!gate.allowed) return { ok: false as const, retryAt: gate.retryAt };
    if (inviteCodeMatches(request.data?.inviteCode, club.data()?.inviteCode)) return { ok: true as const };
    tx.set(throttleRef(), joinThrottleRecordFailure(state, now));
    return { ok: false as const };
  });
  if (!verdict.ok) {
    if (verdict.retryAt) {
      const mins = Math.max(1, Math.ceil((verdict.retryAt - Date.now()) / 60000));
      logger.warn("joinClub locked out by invite-code throttle", { uid });
      throw new HttpsError(
        "resource-exhausted",
        `Joining is paused after too many wrong invite codes. Try again in ${mins} min, or ask an admin to add you.`
      );
    }
    throw new HttpsError("permission-denied", "That invite code isn't valid.");
  }

  const email = typeof request.auth?.token?.email === "string" ? request.auth.token.email.toLowerCase() : null;
  const base = playerIdBase(displayName);

  const playerId = await db().runTransaction(async (tx) => {
    // Read every candidate id up front (transactions need reads before writes).
    const candidates = Array.from({ length: 20 }, (_, i) => (i === 0 ? base : base + (i + 1)));
    const snaps = await Promise.all(candidates.map((id) => tx.get(db().collection("players").doc(id))));
    const taken = new Set(snaps.filter((s) => s.exists).map((s) => s.id));
    const id = nextFreeId(base, (c) => taken.has(c), 20);
    if (!id) throw new HttpsError("already-exists", "Couldn't pick a player id for that name. Ask an admin.");

    const ref = db().collection("players").doc(id);
    tx.set(ref, {
      displayName,
      authUid: uid,
      ...(handicapIndex !== null
        ? { handicapIndex, handicapUpdatedAt: FieldValue.serverTimestamp() }
        : {}),
      joinedAt: FieldValue.serverTimestamp(),
    });
    if (email) tx.set(ref.collection("private").doc("profile"), { email }, { merge: true });
    return id;
  });

  await setPlayerIdClaim(uid, playerId);
  return { success: true, playerId, alreadyMember: false };
});

/** The caller's private profile fields (GHIN number). */
export const getMyProfile = onCall(async (request) => {
  const { playerId } = await requirePlayer(request, "getMyProfile", { maxCalls: 30, windowSeconds: 60 });
  const snap = await db().collection("players").doc(playerId).collection("private").doc("profile").get();
  return { ghinNumber: (snap.data()?.ghinNumber as string | undefined) ?? null };
});

/**
 * Edit your own profile. Every field is optional; omitted fields are unchanged.
 * Data: { displayName?: string, handicapIndex?: number|null, ghinNumber?: string }
 */
export const updateMyProfile = onCall(async (request) => {
  const { playerId } = await requirePlayer(request, "updateMyProfile", { maxCalls: 20, windowSeconds: 60 });
  const data = request.data ?? {};
  const update: Record<string, unknown> = {};

  if (data.displayName !== undefined) {
    const name = normalizeDisplayName(data.displayName);
    if (!name) throw new HttpsError("invalid-argument", "Name must be 2-40 characters.");
    update.displayName = name;
  }
  if (data.handicapIndex !== undefined) {
    const index = parseHandicapIndex(data.handicapIndex);
    if (index === undefined) throw new HttpsError("invalid-argument", "Handicap index must be between +10 and 54.");
    update.handicapIndex = index === null ? FieldValue.delete() : index;
    update.handicapUpdatedAt = FieldValue.serverTimestamp();
  }
  let ghin: string | undefined;
  if (data.ghinNumber !== undefined) {
    ghin = parseGhinNumber(data.ghinNumber);
    if (ghin === undefined) throw new HttpsError("invalid-argument", "GHIN number should be 5-10 digits.");
  }

  const ref = db().collection("players").doc(playerId);
  if (Object.keys(update).length > 0) await ref.set(update, { merge: true });
  // GHIN numbers stay off the world-readable doc, like email.
  if (ghin !== undefined) {
    await ref
      .collection("private")
      .doc("profile")
      .set({ ghinNumber: ghin === "" ? FieldValue.delete() : ghin }, { merge: true });
  }
  return { success: true, playerId };
});

/**
 * Admin: set many players' handicap indexes at once (e.g. after a GHIN revision).
 * Data: { updates: { playerId: string, handicapIndex: number|null }[] }
 */
export const setPlayerHandicaps = onCall(async (request) => {
  await requireAdmin(request, "setPlayerHandicaps", { maxCalls: 10, windowSeconds: 60 });
  const updates = request.data?.updates;
  if (!Array.isArray(updates) || updates.length === 0 || updates.length > 400) {
    throw new HttpsError("invalid-argument", "updates must be a non-empty list (max 400).");
  }
  const parsed = updates.map((u: unknown, i: number) => {
    const row = (u ?? {}) as { playerId?: unknown; handicapIndex?: unknown };
    if (typeof row.playerId !== "string" || !row.playerId) {
      throw new HttpsError("invalid-argument", `updates[${i}].playerId is required`);
    }
    const index = parseHandicapIndex(row.handicapIndex);
    if (index === undefined) {
      throw new HttpsError("invalid-argument", `updates[${i}]: handicap index must be between +10 and 54.`);
    }
    return { playerId: row.playerId, index };
  });

  const refs = parsed.map((p) => db().collection("players").doc(p.playerId));
  const snaps = await db().getAll(...refs);
  const missing = snaps.filter((s) => !s.exists).map((s) => s.id);
  if (missing.length) throw new HttpsError("not-found", `Unknown players: ${missing.join(", ")}`);

  const batch = db().batch();
  parsed.forEach((p, i) =>
    batch.set(
      refs[i],
      {
        handicapIndex: p.index === null ? FieldValue.delete() : p.index,
        handicapUpdatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    )
  );
  await batch.commit();
  return { success: true, updated: parsed.length };
});

/** Admin: read the club settings (invite code). */
export const getClubConfig = onCall(async (request) => {
  await requireAdmin(request, "getClubConfig", { maxCalls: 30, windowSeconds: 60 });
  const snap = await clubRef().get();
  return { inviteCode: (snap.data()?.inviteCode as string | undefined) ?? null };
});

/**
 * Admin: set or rotate the invite code. Rotating doesn't affect existing members.
 * Data: { inviteCode: string }
 */
export const setClubInviteCode = onCall(async (request) => {
  await requireAdmin(request, "setClubInviteCode", { maxCalls: 10, windowSeconds: 60 });
  const inviteCode = normalizeInviteCode(request.data?.inviteCode);
  if (!inviteCode) {
    throw new HttpsError("invalid-argument", "Invite code must be 6-32 letters, digits or dashes.");
  }
  await clubRef().set({ inviteCode, inviteCodeUpdatedAt: FieldValue.serverTimestamp() }, { merge: true });
  // A new code makes earlier guesses moot, so lift any lockout.
  await throttleRef().delete();
  return { success: true, inviteCode };
});
