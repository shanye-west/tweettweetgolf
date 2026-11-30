import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { requireAdmin } from "../helpers/adminAuth.js";
import {
  cardId,
  days,
  groupPlayers,
  pinEntries,
  standings,
  type Course,
  type Day,
  type Entrant,
  type Group,
  type HoleCard,
  type Invitational,
  type Pair,
} from "./model.js";

function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new HttpsError("failed-precondition", message);
}
function id(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[A-Za-z0-9_-]{1,120}$/.test(value) &&
    !["constructor", "prototype", "__proto__"].includes(value)
  );
}
function sameMembers(actual: string[], expected: string[]) {
  return (
    actual.length === expected.length &&
    new Set(actual).size === actual.length &&
    expected.every((x) => actual.includes(x))
  );
}
export const manageInvitational = onCall(async (request) => {
  await requireAdmin(request, "manageInvitational", {
    maxCalls: 120,
    windowSeconds: 60,
  });
  const input = request.data;
  check(id(input?.eventId), "Choose a valid event ID.");
  const db = getFirestore();
  const ref = db.collection("invitationals").doc(input.eventId);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const event = snap.data() as Invitational | undefined;
    check(
      (event?.revision ?? 0) === input.revision,
      "The event changed. Review the latest details and try again.",
    );
    const patch: Partial<Invitational> = { revision: input.revision + 1 };
    if (input.action === "roster") {
      check(!event?.frozen, "The roster is frozen.");
      check(
        typeof input.name === "string" &&
          input.name.trim() &&
          Number.isFinite(Date.parse(input.start)),
        "Enter the event name and start time.",
      );
      const roster: Entrant[] = input.roster;
      check(
        Array.isArray(roster) &&
          roster.length <= 100 &&
          roster.every((p) => id(p?.id) && Number.isFinite(p.index)),
        "Every entrant needs a player and handicap index.",
      );
      check(
        new Set(roster.map((p) => p.id)).size === roster.length,
        "A player appears twice.",
      );
      const players = roster.length
        ? await tx.getAll(
            ...roster.map((p) => db.collection("players").doc(p.id)),
          )
        : [];
      check(
        players.every((p) => p.exists),
        "Add all entrants to the player directory first.",
      );
      patch.roster = roster
        .map((p, i) => ({
          id: p.id,
          index: p.index,
          name: String(players[i].get("displayName") || p.id),
        }))
        .sort((a, b) => a.index - b.index);
      patch.playerIds = roster.map((p) => p.id);
      patch.name = input.name.trim();
      patch.start = new Date(input.start).toISOString();
      patch.frozen = !!input.freeze;
      if (patch.frozen)
        check(
          roster.length >= 2 && roster.length % 2 === 0,
          "Freeze an even field of at least two players.",
        );
      if (!event) Object.assign(patch, { days: {}, pairs: [], awards: {} });
    } else {
      check(event, "Create the event first.");
      const draft = ref.collection("private").doc("draw");
      const day: Day = input.day;
      const cards = ref.collection("cards");
      if (input.action === "readDraft")
        return { pairs: (await tx.get(draft)).get("pairs") ?? [] };
      if (input.action === "draft" || input.action === "publish") {
        check(
          event.frozen && !event.pairs.length,
          "Freeze the field before entering unpublished pairs.",
        );
        const pairs: Pair[] = input.pairs;
        const half = event.roster.length / 2;
        check(
          Array.isArray(pairs) &&
            pairs.length === half &&
            pairs.every(
              (p, i) =>
                p?.a === event.roster[i].id &&
                (p.b === "" ||
                  event.roster.slice(half).some((r) => r.id === p.b)),
            ),
          "Each pair needs a Tier A and Tier B player.",
        );
        const assigned = pairs.map((p) => p.b).filter(Boolean);
        check(
          new Set(assigned).size === assigned.length,
          "A partner appears twice.",
        );
        if (input.action === "publish") {
          check(
            assigned.length === half,
            "Complete all pairs before publishing.",
          );
          check(
            Date.now() >= Date.parse(event.start) - 48 * 3600000,
            "Publish within 48 hours of the start.",
          );
          patch.pairs = pairs.map(({ a, b }) => ({ a, b }));
          tx.delete(draft);
        } else tx.set(draft, { pairs: pairs.map(({ a, b }) => ({ a, b })) });
      } else if (input.action === "schedule") {
        check(
          days.includes(day) && event.pairs.length && id(input.courseId),
          "Publish pairs and select a course.",
        );
        const groups: Group[] = input.groups;
        check(
          Array.isArray(groups) &&
            groups.every(
              (g) =>
                Array.isArray(g?.pairs) &&
                g.pairs.length >= 1 &&
                g.pairs.length <= 2 &&
                typeof g.time === "string" &&
                (!g.time || /^([01]\d|2[0-3]):[0-5]\d$/.test(g.time)),
            ),
          "Assign up to two pairs per group and a valid tee time.",
        );
        check(
          groups.length === Math.ceil(event.pairs.length / 2) &&
            sameMembers(
              groups.flatMap((g) => g.pairs),
              event.pairs.map((p) => p.a),
            ),
          "Assign every pair once.",
        );
        const courseSnap = await tx.get(
          db.collection("courses").doc(input.courseId),
        );
        const course = courseSnap.data() as Course | undefined;
        check(
          course &&
            course.rating > 0 &&
            course.slope > 0 &&
            course.holes.length === 18,
          "Select a rated 18-hole tee set.",
        );
        const previous = await tx.get(cards.where("day", "==", day));
        check(
          !event.days[day]?.locked &&
            previous.docs.every((d) =>
              [
                ...Object.values(d.get("gross")),
                ...Object.values(d.get("pins")),
              ].every((v) => v == null),
            ),
          "This day already has scores or is locked.",
        );
        const next = new Set<string>();
        groups.forEach((g, i) =>
          course.holes.forEach((h) => {
            const key = cardId(day, i, h.number);
            next.add(key);
            tx.set(cards.doc(key), {
              day,
              group: i,
              hole: h.number,
              players: groupPlayers(g, event.pairs),
              par3: h.par === 3,
              gross: {},
              pins: {},
            } satisfies HoleCard);
          }),
        );
        for (const old of previous.docs)
          if (!next.has(old.id)) tx.delete(old.ref);
        const { name, tees = "", rating, slope, par, holes } = course;
        patch.days = {
          ...event.days,
          [day]: {
            courseId: input.courseId,
            course: { name, tees, rating, slope, par, holes },
            groups,
            locked: false,
          },
        };
      } else if (input.action === "lock") {
        const schedule = event.days[day];
        check(
          days.includes(day) && schedule && typeof input.locked === "boolean",
          "Choose a scheduled day.",
        );
        patch.days = {
          ...event.days,
          [day]: { ...schedule, locked: input.locked },
        };
        if (!input.locked)
          patch.awards = Object.fromEntries(
            Object.entries(event.awards).filter(
              ([k]) =>
                k === "team" + (day === "1" ? "2" : "1") ||
                k.startsWith("pin-" + (day === "1" ? "2" : "1") + "-"),
            ),
          );
      } else if (input.action === "override") {
        check(
          days.includes(day) &&
            !event.days[day]?.locked &&
            Number.isInteger(input.group) &&
            Number.isInteger(input.hole),
          "Unlock the day before correcting it.",
        );
        const card = await tx.get(
          cards.doc(cardId(day, input.group, input.hole)),
        );
        const field = input.field;
        check(
          card.exists &&
            card.get("players").includes(input.player) &&
            (field === "gross" || (field === "pins" && card.get("par3"))),
          "Invalid card entry.",
        );
        check(
          input.value === null ||
            (Number.isSafeInteger(input.value) &&
              input.value >= (field === "gross" ? 1 : 0)),
          "Invalid score or distance.",
        );
        tx.update(card.ref, { [field + "." + input.player]: input.value });
      } else if (input.action === "award") {
        const key = input.category;
        const records = (await tx.get(cards)).docs.map(
          (d) => d.data() as HoleCard,
        );
        const pin = /^pin-([12])-(\d+)$/.exec(key);
        const relevant = pin
          ? [pin[1] as Day]
          : key === "team1"
            ? ["1" as Day]
            : key === "team2"
              ? ["2" as Day]
              : days;
        check(
          relevant.every((d) => event.days[d]?.locked),
          "Lock the relevant scorecards before confirming awards.",
        );
        let eligible: string[];
        if (pin)
          eligible = pinEntries(records, pin[1] as Day, Number(pin[2])).map(
            ([pid]) => pid,
          );
        else {
          check(
            ["gross", "net", "team1", "team2"].includes(key),
            "Unknown award.",
          );
          eligible = standings(event, records, key)
            .filter((r) => r.thru === relevant.length * 18)
            .map((r) => r.id);
        }
        const winners: string[] = input.winners;
        check(
          Array.isArray(winners) &&
            winners.every((w) => eligible.includes(w)) &&
            new Set(winners).size === winners.length,
          "Choose eligible finishers.",
        );
        patch.awards = { ...event.awards, [key]: winners };
      } else check(false, "Unknown event action.");
    }
    // Replace top-level maps wholesale, including cleared awards.
    if (snap.exists) tx.update(ref, { ...patch });
    else tx.create(ref, patch);
    return { revision: patch.revision };
  });
});
