import { describe, expect, it } from "vitest";
import {
  pinEntries,
  standings,
  strokes,
  type Course,
  type Day,
  type HoleCard,
  type Invitational,
} from "./model.js";
const course: Course = {
  name: "North",
  tees: "Blue",
  rating: 72,
  slope: 113,
  par: 72,
  holes: Array.from({ length: 18 }, (_, i) => ({
    number: i + 1,
    par: 4,
    hcpIndex: i + 1,
  })),
};
const roster = [
  { id: "a", name: "A", index: -2 },
  { id: "b", name: "B", index: 20 },
];
const schedule = {
  courseId: "north",
  course,
  locked: false,
  groups: [{ pairs: ["a"], time: "" }],
};
const field: Invitational = {
  name: "Test",
  start: "",
  roster,
  frozen: true,
  pairs: [{ a: "a", b: "b" }],
  days: {
    "1": schedule,
    "2": { ...schedule, course: { ...course, rating: 74 } },
  },
  awards: {},
  revision: 1,
};
const cards: HoleCard[] = (["1", "2"] as Day[]).flatMap((day) =>
  course.holes.map((h) => ({
    day,
    group: 0,
    hole: h.number,
    par3: false,
    players: ["a", "b"],
    gross: { a: h.number % 2 ? 3 : 6, b: 5 },
    pins: {},
  })),
);
describe("Invitational stroke play", () => {
  it("allocates all strokes and puts plus-handicap givebacks on the easiest holes", () => {
    for (const index of [-21, -2, 0, 18, 20, 42])
      expect(
        course.holes.reduce(
          (n, h) => n + strokes(index, course, h.hcpIndex),
          0,
        ),
      ).toBe(index);
    expect(strokes(20, course, 2)).toBe(2);
    expect(strokes(-2, course, 17)).toBe(-1);
  });
  it("totals both days and counts the lower partner net on each hole", () => {
    expect(
      standings(field, cards, "gross").map((r) => [r.id, r.total, r.thru]),
    ).toEqual([
      ["a", 162, 36],
      ["b", 180, 36],
    ]);
    expect(standings(field, cards, "net").map((r) => [r.id, r.total])).toEqual([
      ["b", 138],
      ["a", 164],
    ]);
    // Day 1: nine odd threes (17 is a four), eight even fours and one even three.
    expect(standings(field, cards, "team1")[0].total).toBe(63);
    expect(standings(field, cards, "team2")[0].total).toBe(61);
  });
  it("shows pending best balls and recomputes after clears and corrections", () => {
    const partial = { ...cards[0], gross: { a: 3, b: null } };
    expect(standings(field, [partial], "team1")[0]).toMatchObject({
      total: 3,
      thru: 1,
      provisional: true,
    });
    expect(
      standings(
        field,
        [{ ...partial, gross: { a: null, b: null } }],
        "team1",
      )[0].thru,
    ).toBe(0);
    expect(
      standings(field, [{ ...partial, gross: { a: 3, b: 4 } }], "team1")[0],
    ).toMatchObject({ total: 2, provisional: false });
  });
  it("keeps equal pin distances including zero, scoped by day and hole", () => {
    const entry = { ...cards[0], par3: true, pins: { a: 0, b: 0 } };
    expect(
      pinEntries(
        [entry, { ...entry, day: "2" }, { ...entry, hole: 2 }],
        "1",
        1,
      ),
    ).toEqual([
      ["a", 0],
      ["b", 0],
    ]);
  });
});
