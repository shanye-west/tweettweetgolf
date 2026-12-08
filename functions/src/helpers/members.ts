/**
 * Pure validation for self-service membership: joining the club with an
 * invite code and editing your own profile (name, handicap index, GHIN).
 * Kept free of Firebase imports so it is unit-testable.
 */

/** WHS caps the index at 54.0; allow plus handicaps down to +10. */
export const MIN_HANDICAP_INDEX = -10;
export const MAX_HANDICAP_INDEX = 54;

/** Trim and collapse whitespace; null when not a usable display name. */
export function normalizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  return name.length >= 2 && name.length <= 40 ? name : null;
}

/**
 * A handicap index rounded to one decimal, `null` to clear it, or
 * `undefined` when the value is invalid. Plus handicaps are negative.
 */
export function parseHandicapIndex(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
  if (n < MIN_HANDICAP_INDEX || n > MAX_HANDICAP_INDEX) return undefined;
  return Math.round(n * 10) / 10;
}

/** A GHIN number (digits only, 5-10 long), `""` to clear, `undefined` if invalid. */
export function parseGhinNumber(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const v = raw.trim();
  if (v === "") return "";
  return /^\d{5,10}$/.test(v) ? v : undefined;
}

/** "Jim O'Neil Jr." -> "pJimONeilJr"; follows the existing "pFirstLast" id convention. */
export function playerIdBase(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1));
  const core = words.join("").slice(0, 30);
  return "p" + (core || "Player");
}

/** First of `base`, `base2`, `base3`, ... not in `taken`. */
export function nextFreeId(base: string, isTaken: (id: string) => boolean, max = 99): string | null {
  for (let i = 1; i <= max; i++) {
    const id = i === 1 ? base : base + i;
    if (!isTaken(id)) return id;
  }
  return null;
}

/** Invite codes: 6-32 letters, digits or dashes; compared case-insensitively. */
export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toUpperCase();
  return /^[A-Z0-9-]{6,32}$/.test(v) ? v : null;
}

export function inviteCodeMatches(given: unknown, expected: unknown): boolean {
  const g = normalizeInviteCode(given);
  const e = normalizeInviteCode(expected);
  return g !== null && e !== null && g === e;
}

/**
 * Persistent, club-wide throttle on wrong invite codes. The in-memory rate
 * limiter is per instance and per uid, and accounts are free to create, so a
 * guesser could rotate accounts. This caps *total* wrong guesses across all
 * accounts and instances. Legit joiners hitting a lockout can ask an admin to
 * link them manually.
 */
export interface JoinThrottleState {
  windowStart: number; // ms epoch
  failures: number;
}
export const JOIN_THROTTLE = { maxFailures: 20, windowMs: 60 * 60 * 1000 };

/** Whether a join attempt may proceed, and when the lockout lifts if not. */
export function joinThrottleCheck(
  state: JoinThrottleState | undefined,
  now: number,
  cfg = JOIN_THROTTLE
): { allowed: true } | { allowed: false; retryAt: number } {
  if (!state || now - state.windowStart >= cfg.windowMs) return { allowed: true };
  if (state.failures < cfg.maxFailures) return { allowed: true };
  return { allowed: false, retryAt: state.windowStart + cfg.windowMs };
}

/** The state after one more wrong code. */
export function joinThrottleRecordFailure(
  state: JoinThrottleState | undefined,
  now: number,
  cfg = JOIN_THROTTLE
): JoinThrottleState {
  if (!state || now - state.windowStart >= cfg.windowMs) return { windowStart: now, failures: 1 };
  return { windowStart: state.windowStart, failures: state.failures + 1 };
}
