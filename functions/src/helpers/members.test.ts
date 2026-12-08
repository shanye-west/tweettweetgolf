import { describe, expect, it } from "vitest";
import {
  inviteCodeMatches,
  joinThrottleCheck,
  joinThrottleRecordFailure,
  nextFreeId,
  normalizeDisplayName,
  normalizeInviteCode,
  parseGhinNumber,
  parseHandicapIndex,
  playerIdBase,
} from "./members";

describe("normalizeDisplayName", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeDisplayName("  Shane   Peterson ")).toBe("Shane Peterson");
  });
  it("rejects too short, too long and non-strings", () => {
    expect(normalizeDisplayName("A")).toBeNull();
    expect(normalizeDisplayName("x".repeat(41))).toBeNull();
    expect(normalizeDisplayName(42)).toBeNull();
  });
});

describe("parseHandicapIndex", () => {
  it("rounds to one decimal and accepts numeric strings", () => {
    expect(parseHandicapIndex(12.34)).toBe(12.3);
    expect(parseHandicapIndex("8.0")).toBe(8);
  });
  it("accepts plus handicaps as negatives", () => {
    expect(parseHandicapIndex(-2.1)).toBe(-2.1);
  });
  it("null clears; out of range / garbage is invalid", () => {
    expect(parseHandicapIndex(null)).toBeNull();
    expect(parseHandicapIndex(54.1)).toBeUndefined();
    expect(parseHandicapIndex(-10.5)).toBeUndefined();
    expect(parseHandicapIndex("abc")).toBeUndefined();
    expect(parseHandicapIndex("")).toBeUndefined();
    expect(parseHandicapIndex(Number.NaN)).toBeUndefined();
  });
});

describe("parseGhinNumber", () => {
  it("accepts 5-10 digits, empty clears", () => {
    expect(parseGhinNumber(" 1234567 ")).toBe("1234567");
    expect(parseGhinNumber("")).toBe("");
  });
  it("rejects letters and bad lengths", () => {
    expect(parseGhinNumber("12a45")).toBeUndefined();
    expect(parseGhinNumber("1234")).toBeUndefined();
    expect(parseGhinNumber(12345)).toBeUndefined();
  });
});

describe("player ids", () => {
  it("follows the pFirstLast convention", () => {
    expect(playerIdBase("jim o'neil jr.")).toBe("pJimOneilJr");
    expect(playerIdBase("Shane Peterson")).toBe("pShanePeterson");
    expect(playerIdBase("!!!")).toBe("pPlayer");
  });
  it("suffixes until free", () => {
    const taken = new Set(["pBob", "pBob2"]);
    expect(nextFreeId("pBob", (id) => taken.has(id))).toBe("pBob3");
    expect(nextFreeId("pAl", () => false)).toBe("pAl");
    expect(nextFreeId("pX", () => true, 3)).toBeNull();
  });
});

describe("invite codes", () => {
  it("normalizes and compares case-insensitively", () => {
    expect(normalizeInviteCode(" birdie-2027 ")).toBe("BIRDIE-2027");
    expect(inviteCodeMatches("birdie-2027", "BIRDIE-2027")).toBe(true);
  });
  it("never matches when either side is missing or malformed", () => {
    expect(inviteCodeMatches("abc", "abc")).toBe(false);
    expect(inviteCodeMatches("BIRDIE-2027", undefined)).toBe(false);
    expect(inviteCodeMatches(undefined, undefined)).toBe(false);
  });
});

describe("join throttle", () => {
  const cfg = { maxFailures: 3, windowMs: 1000 };
  it("allows with no history or an expired window", () => {
    expect(joinThrottleCheck(undefined, 0, cfg)).toEqual({ allowed: true });
    expect(joinThrottleCheck({ windowStart: 0, failures: 99 }, 1000, cfg)).toEqual({ allowed: true });
  });
  it("blocks once failures reach the cap inside the window", () => {
    let s = joinThrottleRecordFailure(undefined, 100, cfg);
    s = joinThrottleRecordFailure(s, 200, cfg);
    expect(joinThrottleCheck(s, 300, cfg)).toEqual({ allowed: true });
    s = joinThrottleRecordFailure(s, 300, cfg);
    expect(s).toEqual({ windowStart: 100, failures: 3 });
    expect(joinThrottleCheck(s, 400, cfg)).toEqual({ allowed: false, retryAt: 1100 });
  });
  it("starts a fresh window after expiry", () => {
    const s = joinThrottleRecordFailure({ windowStart: 0, failures: 3 }, 5000, cfg);
    expect(s).toEqual({ windowStart: 5000, failures: 1 });
  });
});
