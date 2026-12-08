/**
 * Seed dummy data for trying the friends app: 3 courses, 7 fake players, and
 * a few weeks of rounds (foursomes, twosomes, solo rounds, one live round
 * today that includes the real admin, and one upcoming round).
 *
 * Every doc it creates carries `dummy: true` (outings also have ids starting
 * with "dummy-"), so it can be undone:
 *
 *   node scripts/seed-dummy-friends.mjs            # create / overwrite
 *   node scripts/seed-dummy-friends.mjs --clean    # delete everything it made
 *
 * WRITES TO PRODUCTION (tweettweetgolfapp). Uses ../service-account.json.
 * The real player `pShanePeterson` is referenced but never modified.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(resolve(here, "../functions/package.json"));
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { groupResults, holeStrokes } = await import("../functions/lib/outings/model.js");

const PROJECT = "tweettweetgolfapp";
const key = JSON.parse(readFileSync(resolve(here, "../service-account.json"), "utf8"));
if (key.project_id !== PROJECT) throw new Error(`service-account.json is for ${key.project_id}, expected ${PROJECT}`);
initializeApp({ projectId: PROJECT, credential: cert(key) });
const db = getFirestore();

const ME = "pShanePeterson";

// ---------------------------------------------------------------- fixtures

function holes(pars, hcps) {
  return pars.map((par, i) => ({ number: i + 1, par, hcpIndex: hcps[i] }));
}
const COURSES = {
  "dummy-pine-hollow": {
    name: "Pine Hollow Golf Club",
    tees: "Blue",
    rating: 71.8,
    slope: 128,
    par: 72,
    holes: holes(
      [4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5],
      [7, 3, 15, 1, 11, 17, 9, 5, 13, 8, 2, 16, 4, 12, 6, 18, 10, 14]
    ),
  },
  "dummy-cedar-ridge": {
    name: "Cedar Ridge",
    tees: "White",
    rating: 70.2,
    slope: 122,
    par: 71,
    holes: holes(
      [4, 4, 3, 5, 4, 4, 3, 4, 4, 5, 4, 3, 4, 4, 5, 3, 4, 4],
      [5, 9, 17, 1, 13, 3, 15, 11, 7, 2, 10, 18, 6, 14, 4, 16, 8, 12]
    ),
  },
  "dummy-lakeside-links": {
    name: "Lakeside Links",
    tees: "Gold",
    rating: 72.6,
    slope: 133,
    par: 72,
    holes: holes(
      [5, 4, 4, 3, 4, 4, 5, 3, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4],
      [9, 3, 7, 17, 1, 11, 5, 15, 13, 4, 18, 8, 2, 12, 6, 16, 10, 14]
    ),
  },
};

const PLAYERS = {
  pMikeDonnelly: { displayName: "Mike Donnelly", handicapIndex: 8.4 },
  pJakeRusso: { displayName: "Jake Russo", handicapIndex: 14.2 },
  pTomBecker: { displayName: "Tom Becker", handicapIndex: 3.1 },
  pChrisAlvarez: { displayName: "Chris Alvarez", handicapIndex: 18.7 },
  pDannyOBrien: { displayName: "Danny O'Brien", handicapIndex: 11.5 },
  pRyanPark: { displayName: "Ryan Park", handicapIndex: 22.3 },
  pMattKeller: { displayName: "Matt Keller", handicapIndex: 6.9 },
};
const ALL8 = [ME, ...Object.keys(PLAYERS)];

// [daysAgo, course, name|null, groups (tee time + players), thru (null = 18), status]
const ROUNDS = [
  [0, "dummy-pine-hollow", "Sunday Skins", [["08:00", [ME, "pMikeDonnelly", "pJakeRusso", "pTomBecker"], 11], ["08:10", ["pChrisAlvarez", "pDannyOBrien", "pRyanPark", "pMattKeller"], 9]], "live"],
  [-5, "dummy-lakeside-links", "Saturday Game", [["07:30", [ME, "pTomBecker", "pDannyOBrien", "pRyanPark"], 0], ["07:40", ["pMikeDonnelly", "pJakeRusso", "pChrisAlvarez", "pMattKeller"], 0]], "live"],
  [1, "dummy-cedar-ridge", null, [["15:20", ["pTomBecker"]]], "final"],
  [3, "dummy-lakeside-links", null, [["09:00", ["pMikeDonnelly", "pMattKeller"]]], "final"],
  [6, "dummy-cedar-ridge", "Saturday Game", [["08:00", [ME, "pChrisAlvarez", "pRyanPark", "pMattKeller"]], ["08:10", ["pMikeDonnelly", "pJakeRusso", "pTomBecker", "pDannyOBrien"]]], "final"],
  [8, "dummy-lakeside-links", null, [["12:40", ["pRyanPark"]]], "final"],
  [10, "dummy-pine-hollow", null, [["10:10", ["pChrisAlvarez", "pDannyOBrien", "pJakeRusso"]]], "final"],
  [13, "dummy-lakeside-links", "Saturday Game", [["08:20", [ME, "pTomBecker", "pMattKeller", "pMikeDonnelly"]]], "final"],
  [15, "dummy-pine-hollow", null, [["16:00", ["pDannyOBrien"]]], "final"],
  [16, "dummy-cedar-ridge", null, [["14:00", [ME]]], "final"],
  [17, "dummy-cedar-ridge", null, [["09:30", ["pJakeRusso", "pRyanPark", "pChrisAlvarez", ME]]], "final"],
  [20, "dummy-pine-hollow", "Member-Guest Warmup", [["08:00", ["pTomBecker", "pRyanPark", "pDannyOBrien", "pJakeRusso"]], ["08:10", [ME, "pMikeDonnelly", "pChrisAlvarez", "pMattKeller"]]], "final"],
];

// ---------------------------------------------------------------- helpers

/** Deterministic RNG so re-running produces the same rounds. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const pad = (n) => String(n).padStart(2, "0");
function isoDaysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A plausible gross for one hole: par + strokes received + noise. */
function grossFor(rand, par, received) {
  const r = rand();
  let noise = r < 0.17 ? -1 : r < 0.66 ? 0 : r < 0.89 ? 1 : r < 0.97 ? 2 : 3;
  if (par === 5 && rand() < 0.03) noise = -2 - received; // the odd eagle
  return Math.max(2, par + Math.round(received * 0.85) + noise);
}

// ---------------------------------------------------------------- clean

async function clean() {
  const outings = await db.collection("outings").where("dummy", "==", true).get();
  for (const o of outings.docs) await db.recursiveDelete(o.ref);
  const batch = db.batch();
  const players = await db.collection("players").where("dummy", "==", true).get();
  const courses = await db.collection("courses").where("dummy", "==", true).get();
  for (const d of [...players.docs, ...courses.docs]) {
    batch.delete(d.ref.collection("private").doc("profile"));
    batch.delete(d.ref);
  }
  await batch.commit();
  console.log(`Deleted ${outings.size} rounds, ${players.size} players, ${courses.size} courses.`);
}

// ---------------------------------------------------------------- seed

async function seed() {
  const meSnap = await db.collection("players").doc(ME).get();
  if (!meSnap.exists) throw new Error(`${ME} not found — sign up in the app first.`);
  const me = meSnap.data();
  const myUid = me.authUid;

  const base = db.batch();
  for (const [id, c] of Object.entries(COURSES)) base.set(db.collection("courses").doc(id), { ...c, dummy: true });
  for (const [id, p] of Object.entries(PLAYERS)) {
    base.set(db.collection("players").doc(id), {
      ...p,
      dummy: true,
      handicapUpdatedAt: FieldValue.serverTimestamp(),
      joinedAt: FieldValue.serverTimestamp(),
    });
  }
  await base.commit();
  console.log(`Players: ${ALL8.length} (you + ${Object.keys(PLAYERS).length} dummies). Courses: ${Object.keys(COURSES).length}.`);

  const nameOf = (id) => (id === ME ? me.displayName : PLAYERS[id].displayName);
  // Your real index if set; otherwise null (plays scratch for net).
  const indexOf = (id) => (id === ME ? (typeof me.handicapIndex === "number" ? me.handicapIndex : null) : PLAYERS[id].handicapIndex);
  // For generating believable scores only.
  const genIndex = (id) => indexOf(id) ?? 12;

  for (const [i, [daysAgo, courseId, name, groupDefs, status]] of ROUNDS.entries()) {
    const rand = rng(1000 + i * 97);
    const course = COURSES[courseId];
    const date = isoDaysAgo(daysAgo);
    const groups = groupDefs.map(([teeTime, playerIds], gi) => ({ id: "g" + (gi + 1), teeTime, playerIds }));
    const playerIds = groups.flatMap((g) => g.playerIds);
    const players = playerIds.map((id) => ({ id, name: nameOf(id), index: indexOf(id) }));
    const creator = playerIds.includes(ME) ? ME : playerIds[0];
    const outing = {
      name: name ?? `${course.name} · ${date}`,
      date,
      courseId,
      course,
      createdBy: creator,
      organizerIds: [creator],
      players,
      groups,
      playerIds,
      status,
      revision: 1,
      dummy: true,
      createdAt: FieldValue.serverTimestamp(),
    };

    const cards = [];
    for (const [gi, g] of groups.entries()) {
      const thru = groupDefs[gi][2] ?? 18;
      const authorizedUids = myUid && (g.playerIds.includes(ME) || creator === ME) ? [myUid] : [];
      for (const h of course.holes) {
        const gross = {};
        const pins = {};
        for (const id of g.playerIds) {
          if (h.number <= thru) {
            const received = holeStrokes({ id, name: "", index: genIndex(id) }, course, h.hcpIndex);
            gross[id] = grossFor(rand, h.par, received);
          }
          if (h.par === 3 && h.number <= thru && rand() < 0.35) pins[id] = Math.round(30 + rand() * 500);
        }
        cards.push({ group: g.id, hole: h.number, players: g.playerIds, par3: h.par === 3, gross, pins, authorizedUids });
      }
    }

    const results = {};
    for (const g of groups) Object.assign(results, groupResults(outing, g.id, cards.filter((c) => c.group === g.id)));
    const anyScore = Object.values(results).some((r) => r.thru > 0);

    const ref = db.collection("outings").doc(`dummy-${date}-${i}`);
    const batch = db.batch();
    batch.set(ref, { ...outing, ...(anyScore ? { results, resultsUpdatedAt: FieldValue.serverTimestamp() } : {}) });
    for (const c of cards) batch.set(ref.collection("cards").doc(`${c.group}_${c.hole}`), c);
    await batch.commit();

    const summary = players
      .map((p) => results[p.id])
      .map((r, k) => `${players[k].name.split(" ")[0]} ${r?.thru ? r.gross + (r.thru < 18 ? `(${r.thru})` : "") : "-"}`)
      .join(", ");
    console.log(`${date} ${status.padEnd(5)} ${outing.name}: ${summary}`);
  }
}

if (process.argv.includes("--clean")) await clean();
else await seed();
