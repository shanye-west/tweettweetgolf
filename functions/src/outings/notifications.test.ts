import { describe, expect, it } from "vitest";
import type { Course, PlayerResult } from "./model";
import {
  addedPlayers,
  finalSummary,
  nameList,
  newUnderParScores,
  shortDate,
  teeTimeLabel,
  toParLabel,
  underParTitle,
} from "./notifications";

const pars = [4, 4, 3, 5, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];
const course: Course = {
  name: "Test CC",
  tees: "Blue",
  rating: 72,
  slope: 113,
  par: 72,
  holes: pars.map((par, i) => ({ number: i + 1, par, hcpIndex: i + 1 })),
};
const players = [
  { id: "pA", name: "Al", index: 0 },
  { id: "pB", name: "Bob", index: 18 },
  { id: "pC", name: "Cy", index: null },
];
const res = (gross: number, net: number, thru = 18): PlayerResult => ({ gross, net, par: 72, thru, birdies: 0, eagles: 0 });

describe("addedPlayers", () => {
  it("returns only new players, never the caller", () => {
    expect(addedPlayers(["pA"], ["pA", "pB", "pC"], "pC")).toEqual(["pB"]);
    expect(addedPlayers([], ["pA", "pB"], "pA")).toEqual(["pB"]);
    expect(addedPlayers(["pA", "pB"], ["pA"], "pA")).toEqual([]);
  });
});

describe("labels", () => {
  it("formats dates, tee times and score to par", () => {
    expect(shortDate("2026-12-12")).toBe("Sat, Dec 12");
    expect(teeTimeLabel("13:05")).toBe("1:05 PM");
    expect(teeTimeLabel("00:30")).toBe("12:30 AM");
    expect(teeTimeLabel("")).toBe("");
    expect(toParLabel(72, 72)).toBe("E");
    expect(toParLabel(75, 72)).toBe("+3");
    expect(toParLabel(70, 72)).toBe("-2");
  });
  it("lists names", () => {
    expect(nameList(["Al"])).toBe("Al");
    expect(nameList(["Al", "Bob"])).toBe("Al and Bob");
    expect(nameList(["Al", "Bob", "Cy", "Di", "Ed"])).toBe("Al, Bob and 3 others");
  });
});

describe("newUnderParScores", () => {
  const o = { course };
  it("alerts new birdies and better, not pars or unchanged scores", () => {
    // hole 1 is a par 4
    const alerts = newUnderParScores(o, { gross: { pA: 3 } }, { hole: 1, gross: { pA: 3, pB: 3, pC: 4 } });
    expect(alerts).toEqual([{ playerId: "pB", hole: 1, par: 4, gross: 3, kind: "birdie" }]);
  });
  it("names eagles, albatrosses and aces", () => {
    const kinds = (hole: number, gross: number) => newUnderParScores(o, undefined, { hole, gross: { pA: gross } })[0]?.kind;
    expect(kinds(4, 3)).toBe("eagle"); // par 5
    expect(kinds(4, 2)).toBe("albatross");
    expect(kinds(3, 1)).toBe("Hole-in-one"); // par 3
    expect(kinds(3, 3)).toBeUndefined();
  });
  it("ignores cleared scores and deleted cards", () => {
    expect(newUnderParScores(o, { gross: { pA: 3 } }, { hole: 1, gross: { pA: null } })).toEqual([]);
    expect(newUnderParScores(o, { gross: { pA: 3 } }, undefined)).toEqual([]);
  });
  it("titles read naturally", () => {
    expect(underParTitle("Al", { playerId: "pA", hole: 7, par: 4, gross: 3, kind: "birdie" })).toBe("🐦 Al made a birdie on 7");
    expect(underParTitle("Al", { playerId: "pA", hole: 4, par: 5, gross: 3, kind: "eagle" })).toBe("🦅 Al made an eagle on 4");
  });
});

describe("finalSummary", () => {
  it("names low gross and low net among finishers, and each player's line", () => {
    const s = finalSummary({ players, course }, { pA: res(78, 78), pB: res(90, 72), pC: res(40, 40, 9) });
    expect(s.leaders).toBe("Low gross: Al 78 · Low net: Bob 72");
    expect(s.yourLine.get("pB")).toBe("You shot 90 (net 72)");
    expect(s.yourLine.get("pC")).toBe("You shot 40 (net 40) thru 9");
  });
  it("falls back to partial rounds when nobody finished", () => {
    const s = finalSummary({ players, course }, { pA: res(40, 40, 9), pB: res(0, 0, 0) });
    expect(s.leaders).toBe("Low gross: Al 40 · Low net: Al 40");
    expect(s.yourLine.has("pB")).toBe(false);
  });
  it("is empty when nobody scored", () => {
    expect(finalSummary({ players, course }, {}).leaders).toBe("");
  });
});
