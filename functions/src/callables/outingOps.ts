/**
 * Outing callables: any member starts a round, its organizers (and admins)
 * edit it, finalize it, or delete it. Score entry itself is a direct client
 * write to the per-hole cards (see firestore.rules `outings`), so it works
 * offline; `overrideOutingScore` is the online-only admin correction path.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue, type DocumentReference } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { requirePlayer } from "../helpers/adminAuth.js";
import { notify } from "../messaging/notify.js";
import { addedPlayers, finalSummary, nameList, shortDate, teeTimeLabel } from "../outings/notifications.js";
import {
  cardId,
  isValidDate,
  resolveGroups,
  scoredGroups,
  validateGroups,
  MAX_GROSS,
  type Course,
  type GroupInput,
  type Outing,
  type OutingCard,
  type OutingPlayer,
} from "../outings/model.js";

const db = () => getFirestore();
const LIMITS = { maxCalls: 60, windowSeconds: 60 };

function check(ok: unknown, message: string, code: "failed-precondition" | "invalid-argument" = "failed-precondition"): asserts ok {
  if (!ok) throw new HttpsError(code, message);
}

const docId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(v);

async function canManage(outing: Outing, playerId: string, isAdmin: () => Promise<boolean>) {
  return outing.organizerIds.includes(playerId) || (await isAdmin());
}

/**
 * Create (no outingId) or update an outing.
 *
 * Data: { outingId?, revision?, name?, date, courseId, groups: { id?, teeTime, playerIds }[] }
 *
 * Groups that already have scores keep their players (tee time may change);
 * unscored groups can be reshuffled, added or removed. The course can change
 * only while nothing has been scored. A player's handicap index is snapshotted
 * the first time they're added and kept for the rest of the round.
 */
export const saveOuting = onCall(async (request) => {
  const caller = await requirePlayer(request, "saveOuting", LIMITS);
  const input = request.data ?? {};
  check(isValidDate(input.date), "Pick a valid date.", "invalid-argument");
  check(docId(input.courseId), "Pick a course.", "invalid-argument");
  check(input.outingId === undefined || docId(input.outingId), "Invalid round.", "invalid-argument");
  const rawName = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  check(rawName.length <= 60, "Name is too long (60 max).", "invalid-argument");

  const groupsIn = (Array.isArray(input.groups) ? input.groups : []) as GroupInput[];
  const wantedIds = [...new Set(groupsIn.flatMap((g) => (Array.isArray(g?.playerIds) ? g.playerIds : [])).filter(docId))];

  const outings = db().collection("outings");
  const ref = input.outingId ? outings.doc(input.outingId) : outings.doc();
  const isAdmin = caller.isAdmin;

  const result = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? (snap.data() as Outing) : undefined;
    if (input.outingId) {
      check(existing, "That round no longer exists.");
      check(existing.revision === input.revision, "The round changed. Review the latest details and try again.");
      check(existing.status === "live", "This round is final. Reopen it to make changes.");
      if (!(await canManage(existing, caller.playerId, isAdmin))) {
        throw new HttpsError("permission-denied", "Only the round's organizer or an admin can edit it.");
      }
    }

    const organizerIds = existing?.organizerIds ?? [caller.playerId];
    const playerRefs = [...new Set([...wantedIds, ...organizerIds])].map((id) => db().collection("players").doc(id));
    const playerSnaps = playerRefs.length ? await tx.getAll(...playerRefs) : [];
    const playerDocs = new Map(playerSnaps.filter((s) => s.exists).map((s) => [s.id, s.data()!]));

    const groupError = validateGroups(groupsIn, new Set(playerDocs.keys()));
    check(!groupError, groupError ?? "", "invalid-argument");

    const cardsCol = ref.collection("cards");
    const cardSnaps = existing ? await tx.get(cardsCol) : null;
    const cards = cardSnaps ? cardSnaps.docs.map((d) => d.data() as OutingCard) : [];
    const scored = scoredGroups(cards);

    let course: Course;
    if (existing && existing.courseId === input.courseId) {
      course = existing.course;
    } else {
      check(scored.size === 0, "The course can't change after scores are entered.");
      const c = (await tx.get(db().collection("courses").doc(input.courseId))).data();
      check(
        c && c.rating > 0 && c.slope > 0 && Array.isArray(c.holes) && c.holes.length === 18,
        "Pick a rated 18-hole tee set."
      );
      const { name, tees = "", rating, slope, par, holes } = c;
      course = {
        name,
        tees,
        rating,
        slope,
        par,
        holes: holes.map((h: { number: number; par: number; hcpIndex: number }) => ({
          number: h.number,
          par: h.par,
          hcpIndex: h.hcpIndex,
        })),
      };
    }

    const groups = resolveGroups(existing?.groups ?? [], groupsIn, scored);
    check(typeof groups !== "string", groups as string);

    // Snapshot handicaps: keep each existing player's snapshot, take the
    // current index for newcomers.
    const prior = new Map((existing?.players ?? []).map((p) => [p.id, p]));
    const players: OutingPlayer[] = groups.flatMap((g) =>
      g.playerIds.map((id) => {
        const doc = playerDocs.get(id)!;
        const kept = prior.get(id);
        return {
          id,
          name: (doc.displayName as string | undefined) ?? id,
          index: kept ? kept.index : typeof doc.handicapIndex === "number" ? doc.handicapIndex : null,
        };
      })
    );

    const uidOf = (id: string) => {
      const uid = playerDocs.get(id)?.authUid;
      return typeof uid === "string" && uid ? [uid] : [];
    };
    const organizerUids = organizerIds.flatMap(uidOf);

    // Cards: scored groups keep their scores (re-stamp who may write, in case
    // someone linked an account since); everything else is (re)built empty.
    const keep = new Set<string>();
    for (const g of groups) {
      const authorizedUids = [...new Set([...g.playerIds.flatMap(uidOf), ...organizerUids])];
      for (const h of course.holes) {
        const id = cardId(g.id, h.number);
        keep.add(id);
        if (scored.has(g.id)) {
          tx.update(cardsCol.doc(id), { authorizedUids });
        } else {
          tx.set(cardsCol.doc(id), {
            group: g.id,
            hole: h.number,
            players: g.playerIds,
            par3: h.par === 3,
            gross: {},
            pins: {},
            authorizedUids,
          } satisfies OutingCard);
        }
      }
    }
    for (const d of cardSnaps?.docs ?? []) if (!keep.has(d.id)) tx.delete(d.ref);

    const outing: Outing = {
      name: rawName || `${course.name} · ${input.date}`,
      date: input.date,
      courseId: input.courseId,
      course,
      createdBy: existing?.createdBy ?? caller.playerId,
      organizerIds,
      players,
      groups,
      playerIds: players.map((p) => p.id),
      status: "live",
      revision: (existing?.revision ?? 0) + 1,
    };
    tx.set(ref, {
      ...outing,
      ...(existing ? { updatedAt: FieldValue.serverTimestamp() } : { createdAt: FieldValue.serverTimestamp() }),
    }, { merge: true });
    const callerName = (playerDocs.get(caller.playerId)?.displayName as string | undefined) ?? "Someone";
    return {
      outingId: ref.id,
      revision: outing.revision,
      added: addedPlayers(existing?.playerIds ?? [], outing.playerIds, caller.playerId),
      outing,
      callerName,
    };
  });
  const { added, outing, callerName, ...saved } = result;
  await notifyAddedPlayers(saved.outingId, outing, added, callerName);
  return { success: true, ...saved };
});

/** "Bob added you to a round" → each newly added player. Best-effort. */
async function notifyAddedPlayers(outingId: string, outing: Outing, added: string[], callerName: string) {
  try {
    for (const id of added) {
      const tee = teeTimeLabel(outing.groups.find((g) => g.playerIds.includes(id))?.teeTime ?? "");
      await notify([id], {
        category: "roundInvite",
        title: `${callerName} added you to a round`,
        body: [outing.course.name, shortDate(outing.date), tee].filter(Boolean).join(" · "),
        link: `/rounds/${outingId}`,
      });
    }
  } catch (e) {
    logger.error("saveOuting notify failed", e);
  }
}

/**
 * A round just went final: participants get their score and the leaders;
 * every other member gets "friends posted a round". Best-effort.
 */
async function notifyRoundFinal(outingId: string) {
  try {
    const snap = await db().collection("outings").doc(outingId).get();
    const outing = snap.data() as Outing | undefined;
    if (!outing) return;
    const results = outing.results ?? {};
    const summary = finalSummary(outing, results);
    const link = `/rounds/${outingId}`;
    const played = outing.playerIds.filter((id) => (results[id]?.thru ?? 0) > 0);
    if (played.length === 0) return; // finalized with no scores: nothing to announce

    for (const id of outing.playerIds) {
      await notify([id], {
        category: "roundFinal",
        title: `Final: ${outing.name}`,
        body: [summary.yourLine.get(id), summary.leaders].filter(Boolean).join(". "),
        link,
      });
    }

    const inRound = new Set(outing.playerIds);
    const members = await db().collection("players").select("authUid").get();
    const others = members.docs.filter((d) => !inRound.has(d.id) && d.data().authUid).map((d) => d.id);
    const names = outing.players.filter((p) => played.includes(p.id)).map((p) => p.name);
    await notify(others, {
      category: "friendRound",
      title: `${nameList(names)} posted a round at ${outing.course.name}`,
      body: summary.leaders,
      link,
    });
  } catch (e) {
    logger.error("setOutingStatus notify failed", e);
  }
}

async function loadManaged(
  request: Parameters<typeof requirePlayer>[0],
  name: string
): Promise<{ ref: DocumentReference; outing: Outing; isAdmin: () => Promise<boolean>; playerId: string }> {
  const caller = await requirePlayer(request, name, LIMITS);
  check(docId(request.data?.outingId), "Invalid round.", "invalid-argument");
  const ref = db().collection("outings").doc(request.data.outingId);
  const snap = await ref.get();
  check(snap.exists, "That round no longer exists.");
  const outing = snap.data() as Outing;
  if (!(await canManage(outing, caller.playerId, caller.isAdmin))) {
    throw new HttpsError("permission-denied", "Only the round's organizer or an admin can do that.");
  }
  return { ref, outing, isAdmin: caller.isAdmin, playerId: caller.playerId };
}

/** Finalize (locks every card) or reopen a round. Data: { outingId, revision, status } */
export const setOutingStatus = onCall(async (request) => {
  const { ref } = await loadManaged(request, "setOutingStatus");
  const status = request.data?.status;
  check(status === "live" || status === "final", "Invalid status.", "invalid-argument");
  const result = await db().runTransaction(async (tx) => {
    const outing = (await tx.get(ref)).data() as Outing & { finalNotifiedAt?: unknown };
    check(outing.revision === request.data.revision, "The round changed. Refresh and try again.");
    // Announce a round's results once: reopening to fix a score and
    // finalizing again doesn't re-notify everyone.
    const announce = status === "final" && outing.status !== "final" && !outing.finalNotifiedAt;
    tx.update(ref, {
      status,
      revision: outing.revision + 1,
      updatedAt: FieldValue.serverTimestamp(),
      ...(announce ? { finalNotifiedAt: FieldValue.serverTimestamp() } : {}),
    });
    return { revision: outing.revision + 1, announce };
  });
  if (result.announce) await notifyRoundFinal(ref.id);
  return { success: true, revision: result.revision };
});

/** Delete a round. Organizers may only delete rounds with no scores; admins any. Data: { outingId } */
export const deleteOuting = onCall(async (request) => {
  const { ref, isAdmin } = await loadManaged(request, "deleteOuting");
  const cards = await ref.collection("cards").get();
  const hasScores = scoredGroups(cards.docs.map((d) => d.data() as OutingCard)).size > 0;
  if (hasScores && !(await isAdmin())) {
    throw new HttpsError("failed-precondition", "This round has scores. Ask an admin to delete it.");
  }
  await db().recursiveDelete(ref);
  return { success: true };
});

/**
 * Admin correction of a single gross score for a group they aren't authorized
 * on (organizers and group members write cards directly).
 * Data: { outingId, groupId, hole, playerId, value: number|null }
 */
export const overrideOutingScore = onCall(async (request) => {
  const { ref, outing, isAdmin } = await loadManaged(request, "overrideOutingScore");
  check(await isAdmin(), "Admins only.");
  const { groupId, hole, playerId, value } = request.data ?? {};
  check(outing.status === "live", "Reopen the round before correcting it.");
  check(typeof groupId === "string" && Number.isInteger(hole), "Invalid hole.", "invalid-argument");
  check(
    value === null || (Number.isInteger(value) && value >= 1 && value <= MAX_GROSS),
    `Scores must be 1-${MAX_GROSS}.`,
    "invalid-argument"
  );
  const card = ref.collection("cards").doc(cardId(groupId, hole));
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(card);
    check(snap.exists && (snap.get("players") as string[]).includes(playerId), "Invalid card entry.");
    tx.update(card, { ["gross." + playerId]: value });
  });
  return { success: true };
});
