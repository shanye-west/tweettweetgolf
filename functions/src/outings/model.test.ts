import { describe, expect, it } from "vitest";
import {
  cardId,
  courseHandicap,
  groupResults,
  groupThru,
  holeStrokes,
  isValidDate,
  isValidTeeTime,
  outingStandings,
  resolveGroups,
  scoredGroups,
  validateGroups,
  type Course,
  type Outing,
  type OutingCard,
} from "./model";

const pars = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];
const course: Course = {
  name: "Test CC",
  tees: "Blue",
  rating: 72,
  slope: 113,
  par: 72,
  holes: pars.map((par, i) => ({ number: i + 1, par, hcpIndex: i + 1 })),
};

function outing(partial: Partial<Outing> = {}): Outing {
  return {
    name: "Sat",
    date: "2026-12-12",
    courseId: "c1",
    course,
    createdBy: "pA",
    organizerIds: ["pA"],
    players: [
      { id: "pA", name: "A", index: 0 },
      { id: "pB", name: "B", index: 18 },
      { id: "pC", name: "C", index: null },
    ],
    groups: [
      { id: "g1", teeTime: "08:00", playerIds: ["pA", "pB"] },
      { id: "g2", teeTime: "08:10", playerIds: ["pC"] },
    ],
    playerIds: ["pA", "pB", "pC"],
    status: "live",
    revision: 1,
    ...partial,
  };
}

function card(group: string, hole: number, gross: Record<string, number | null>, players = Object.keys(gross)): OutingCard {
  return { group, hole, players, par3: pars[hole - 1] === 3, gross, pins: {}, authorizedUids: [] };
}

describe("formats", () => {
  it("validates dates and tee times", () => {
    expect(isValidDate("2026-12-12")).toBe(true);
    expect(isValidDate("2026-13-40")).toBe(false);
    expect(isValidDate("12/12/2026")).toBe(false);
    expect(isValidTeeTime("")).toBe(true);
    expect(isValidTeeTime("07:52")).toBe(true);
    expect(isValidTeeTime("7:52")).toBe(false);
    expect(isValidTeeTime("24:00")).toBe(false);
  });
  it("builds card ids", () => {
    expect(cardId("g3", 17)).toBe("g3_17");
  });
});

describe("validateGroups", () => {
  const known = new Set(["pA", "pB", "pC", "pD", "pE"]);
  it("accepts 1-4 distinct known players per group", () => {
    expect(validateGroups([{ teeTime: "08:00", playerIds: ["pA"] }, { teeTime: "", playerIds: ["pB", "pC", "pD", "pE"] }], known)).toBeNull();
  });
  it("rejects empty, oversize, unknown and duplicated players", () => {
    expect(validateGroups([], known)).toMatch(/at least one/);
    expect(validateGroups([{ teeTime: "", playerIds: [] }], known)).toMatch(/1-4/);
    expect(validateGroups([{ teeTime: "", playerIds: ["pA", "pB", "pC", "pD", "pE"] }], known)).toMatch(/1-4/);
    expect(validateGroups([{ teeTime: "", playerIds: ["pZ"] }], known)).toMatch(/unknown/);
    expect(validateGroups([{ teeTime: "", playerIds: ["pA"] }, { teeTime: "", playerIds: ["pA"] }], known)).toMatch(/one group/);
    expect(validateGroups([{ teeTime: "8am", playerIds: ["pA"] }], known)).toMatch(/tee time/);
  });
});

describe("resolveGroups", () => {
  const prev = outing().groups;
  it("assigns new ids after the highest existing one", () => {
    const r = resolveGroups(prev, [...prev, { teeTime: "09:00", playerIds: ["pD"] }], new Set());
    expect(Array.isArray(r) && r.map((g) => g.id)).toEqual(["g1", "g2", "g3"]);
  });
  it("lets unscored groups change but freezes scored ones", () => {
    expect(Array.isArray(resolveGroups(prev, [{ ...prev[0], playerIds: ["pB", "pA"] }, prev[1]], new Set()))).toBe(true);
    expect(resolveGroups(prev, [{ ...prev[0], playerIds: ["pA"] }, prev[1]], new Set(["g1"]))).toMatch(/change its players/);
    expect(resolveGroups(prev, [prev[1]], new Set(["g1"]))).toMatch(/removed/);
    expect(Array.isArray(resolveGroups(prev, [{ ...prev[0], teeTime: "07:00" }, prev[1]], new Set(["g1"])))).toBe(true);
  });
  it("rejects unknown group ids", () => {
    expect(resolveGroups(prev, [{ id: "g9", teeTime: "", playerIds: ["pA"] }], new Set())).toMatch(/Unknown/);
  });
});

describe("scoring helpers", () => {
  it("finds groups with any entry", () => {
    expect([...scoredGroups([card("g1", 1, { pA: null }), card("g2", 1, { pC: 5 })])]).toEqual(["g2"]);
  });
  it("gives strokes from the full course handicap, none for unknown index", () => {
    const o = outing();
    expect(holeStrokes(o.players[1], course, 1)).toBe(1); // 18 → one per hole
    expect(holeStrokes(o.players[0], course, 1)).toBe(0);
    expect(holeStrokes(o.players[2], course, 1)).toBe(0);
    expect(courseHandicap(18, course)).toBe(18);
    expect(courseHandicap(null, course)).toBeNull();
    // CH 25 = one everywhere + a second on handicap holes 1-7
    expect(holeStrokes({ id: "x", name: "x", index: 25 }, course, 7)).toBe(2);
    expect(holeStrokes({ id: "x", name: "x", index: 25 }, course, 8)).toBe(1);
    // plus 2 gives two back on the two easiest holes
    expect(holeStrokes({ id: "x", name: "x", index: -2 }, course, 18)).toBe(-1);
    expect(holeStrokes({ id: "x", name: "x", index: -2 }, course, 16)).toBe(0);
  });
  it("ranks by score to par over holes played, across groups", () => {
    const o = outing();
    const cards = [
      card("g1", 1, { pA: 4, pB: 5 }),
      card("g1", 2, { pA: 5, pB: 5 }),
      card("g2", 1, { pC: 3 }),
    ];
    const gross = outingStandings(o, cards, "gross");
    expect(gross.map((r) => [r.id, r.total - r.par, r.thru])).toEqual([
      ["pC", -1, 1],
      ["pA", 1, 2],
      ["pB", 2, 2],
    ]);
    const net = outingStandings(o, cards, "net");
    expect(net.map((r) => [r.id, r.total - r.par])).toEqual([
      ["pC", -1],
      ["pB", 0],
      ["pA", 1],
    ]);
  });
  it("sorts players with no scores last and counts group thru", () => {
    const o = outing();
    const cards = [card("g1", 1, { pA: 4, pB: 5 }), card("g1", 2, { pA: 4, pB: null })];
    expect(outingStandings(o, cards, "gross").at(-1)?.id).toBe("pC");
    expect(groupThru(o.groups[0], cards)).toBe(1);
  });
});

describe("groupResults", () => {
  it("totals gross, net, par and counts birdies/eagles for the group only", () => {
    const o = outing();
    const g = o.groups.find((x) => x.playerIds.includes("pB"))!;
    const ids = g.playerIds;
    const card = (hole: number, gross: Record<string, number | null>) => ({ group: g.id, hole, gross });
    const res = groupResults(o, g.id, [
      card(1, Object.fromEntries(ids.map((id) => [id, 3]))), // par 4: birdie
      card(4, Object.fromEntries(ids.map((id) => [id, 3]))), // par 5: eagle
      card(2, Object.fromEntries(ids.map((id) => [id, null]))),
      { group: "other", hole: 3, gross: Object.fromEntries(ids.map((id) => [id, 1])) },
    ]);
    expect(Object.keys(res).sort()).toEqual([...ids].sort());
    const b = res.pB;
    expect(b).toMatchObject({ gross: 6, par: 9, thru: 2, birdies: 1, eagles: 1 });
    // pB (index 18, slope 113, rating=par) gets a stroke on hcp holes 1 and 4.
    expect(b.net).toBe(4);
  });
  it("is empty for an unknown group", () => {
    expect(groupResults(outing(), "g99", [])).toEqual({});
  });
});
