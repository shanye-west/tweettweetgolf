/**
 * Pure helpers that decide WHO gets a round notification and WHAT it says.
 * The callables / trigger call these and hand the result to notify(). No
 * Firebase imports, so they're unit-tested directly (notifications.test.ts).
 */
import type { Outing, OutingCard, PlayerResult } from "./model.js";

/** Players newly in the round, excluding whoever made the change. */
export function addedPlayers(before: string[], after: string[], callerId: string): string[] {
  const had = new Set(before);
  return [...new Set(after)].filter((id) => !had.has(id) && id !== callerId);
}

/** "2026-12-12" → "Sat, Dec 12" (the date is a local calendar day, so read it as UTC). */
export function shortDate(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** "13:05" → "1:05 PM"; "" → "". */
export function teeTimeLabel(teeTime: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(teeTime);
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/** Score relative to par: "E", "+3", "-2". */
export function toParLabel(strokes: number, par: number): string {
  const d = strokes - par;
  return d === 0 ? "E" : d > 0 ? `+${d}` : `${d}`;
}

export interface UnderParAlert {
  playerId: string;
  hole: number;
  par: number;
  gross: number;
  /** "Hole-in-one", "albatross", "eagle" or "birdie". */
  kind: string;
}

function underParKind(gross: number, par: number): string | null {
  if (gross === 1) return "Hole-in-one";
  const under = par - gross;
  if (under >= 3) return "albatross";
  if (under === 2) return "eagle";
  if (under === 1) return "birdie";
  return null;
}

/**
 * Birdies-or-better that a card write just created. A score only alerts when
 * it's new or changed and is under par, so re-saving the same score (or
 * fixing someone else's score on the card) doesn't re-alert.
 */
export function newUnderParScores(
  outing: Pick<Outing, "course">,
  before: Pick<OutingCard, "gross"> | undefined,
  after: Pick<OutingCard, "hole" | "gross"> | undefined
): UnderParAlert[] {
  if (!after) return [];
  const hole = outing.course.holes.find((h) => h.number === after.hole);
  if (!hole) return [];
  const alerts: UnderParAlert[] = [];
  for (const [playerId, gross] of Object.entries(after.gross ?? {})) {
    if (gross == null || gross < 1 || before?.gross?.[playerId] === gross) continue;
    const kind = underParKind(gross, hole.par);
    if (kind) alerts.push({ playerId, hole: hole.number, par: hole.par, gross, kind });
  }
  return alerts;
}

export function underParTitle(name: string, alert: UnderParAlert): string {
  if (alert.kind === "Hole-in-one") return `⛳ ${name} made a hole-in-one on ${alert.hole}!`;
  if (alert.kind === "birdie") return `🐦 ${name} made a birdie on ${alert.hole}`;
  return `🦅 ${name} made an ${alert.kind} on ${alert.hole}`;
}

export interface FinalSummary {
  /** e.g. "Low gross: Bob 78 · Low net: Al 68" ("" when nobody scored). */
  leaders: string;
  /** Per participant: "You shot 84 (net 72)" or "You shot 41 (net 36) thru 9". */
  yourLine: Map<string, string>;
}

/**
 * Summary for a finalized round. Leaders come from players who finished all
 * the holes; if nobody did, from everyone with a score.
 */
export function finalSummary(outing: Pick<Outing, "players" | "course">, results: Record<string, PlayerResult>): FinalSummary {
  const holes = outing.course.holes.length;
  const names = new Map(outing.players.map((p) => [p.id, p.name]));
  const scored = Object.entries(results).filter(([, r]) => r.thru > 0);
  const finished = scored.filter(([, r]) => r.thru >= holes);
  const pool = finished.length ? finished : scored;
  const best = (key: "gross" | "net") =>
    pool.reduce<[string, PlayerResult] | null>((acc, cur) => (!acc || cur[1][key] < acc[1][key] ? cur : acc), null);

  const parts: string[] = [];
  const g = best("gross");
  const n = best("net");
  if (g) parts.push(`Low gross: ${names.get(g[0]) ?? g[0]} ${g[1].gross}`);
  if (n) parts.push(`Low net: ${names.get(n[0]) ?? n[0]} ${n[1].net}`);

  const yourLine = new Map<string, string>();
  for (const [id, r] of scored) {
    yourLine.set(id, `You shot ${r.gross} (net ${r.net})${r.thru < holes ? ` thru ${r.thru}` : ""}`);
  }
  return { leaders: parts.join(" · "), yourLine };
}

/** "Bob", "Bob and Al", "Bob, Al and 2 others". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}
