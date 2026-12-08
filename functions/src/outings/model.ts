/**
 * Outings: one day of golf at one course, played by one or more tee-time
 * groups of 1-4 friends. Shared verbatim by the callables and the PWA (the UI
 * imports this file directly), so keep it free of Firebase imports.
 *
 * Scores live one doc per hole per group in `outings/{id}/cards/{group}_{hole}`
 * (the Invitational card pattern): small docs, direct client writes that the
 * offline queue carries, and rules that never let one scorer drop another's key.
 */
import { strokes, type Course } from "../invitational/model.js";

export { strokes };
export type { Course };

export type OutingStatus = "live" | "final";

export interface OutingPlayer {
  id: string;
  name: string;
  /** Handicap index snapshotted when the player was added; null = unknown (plays scratch). */
  index: number | null;
}

export interface OutingGroup {
  /** Stable id ("g1", "g2", ...) — part of each card's doc id. */
  id: string;
  /** "HH:MM" 24h, or "" when not set. */
  teeTime: string;
  playerIds: string[];
}

export interface Outing {
  name: string;
  /** "YYYY-MM-DD" (local date of play). */
  date: string;
  courseId: string;
  course: Course;
  createdBy: string;
  /** Players who may edit the outing and keep score for every group. */
  organizerIds: string[];
  players: OutingPlayer[];
  groups: OutingGroup[];
  /** Flattened player ids, for "rounds I'm in" filtering. */
  playerIds: string[];
  status: OutingStatus;
  revision: number;
  /**
   * Per-player totals, kept up to date by the `onOutingCardWrite` trigger so
   * the activity feed can render a round without reading its cards.
   * Server-written only; absent until the first score.
   */
  results?: Record<string, PlayerResult>;
}

export interface PlayerResult {
  /** Gross strokes over holes played. */
  gross: number;
  /** Net strokes over holes played. */
  net: number;
  /** Par of the holes played. */
  par: number;
  thru: number;
  /** Gross birdies / eagles-or-better. */
  birdies: number;
  eagles: number;
}

export interface OutingCard {
  group: string;
  hole: number;
  players: string[];
  par3: boolean;
  gross: Record<string, number | null>;
  pins: Record<string, number | null>;
  /** Uids allowed to write this card: the group's linked players + organizers. */
  authorizedUids: string[];
}

export const MAX_GROUP_SIZE = 4;
// 20 groups × 18 cards stays under Firestore's 500-writes-per-transaction cap.
export const MAX_GROUPS = 20;
export const MAX_GROSS = 20;

export function cardId(groupId: string, hole: number) {
  return groupId + "_" + hole;
}

export const isValidDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T12:00:00Z"));

export const isValidTeeTime = (v: unknown): v is string =>
  typeof v === "string" && (v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v));

export const isValidGroupId = (v: unknown): v is string => typeof v === "string" && /^g\d{1,3}$/.test(v);

export interface GroupInput {
  id?: string;
  teeTime: string;
  playerIds: string[];
}

/**
 * Validate the groups of a create/update. Returns an error message or null.
 * `knownPlayers` is every player id that exists.
 */
export function validateGroups(groups: unknown, knownPlayers: Set<string>): string | null {
  if (!Array.isArray(groups) || groups.length === 0) return "Add at least one group.";
  if (groups.length > MAX_GROUPS) return `At most ${MAX_GROUPS} groups.`;
  const seen = new Set<string>();
  const ids = new Set<string>();
  for (const [i, raw] of groups.entries()) {
    const g = raw as Partial<GroupInput>;
    const label = `Group ${i + 1}`;
    if (g.id !== undefined) {
      if (!isValidGroupId(g.id)) return `${label}: invalid id.`;
      if (ids.has(g.id)) return `${label}: duplicate group.`;
      ids.add(g.id);
    }
    if (!isValidTeeTime(g.teeTime ?? "")) return `${label}: tee time should look like 08:30.`;
    if (!Array.isArray(g.playerIds) || g.playerIds.length < 1 || g.playerIds.length > MAX_GROUP_SIZE) {
      return `${label}: needs 1-${MAX_GROUP_SIZE} players.`;
    }
    for (const p of g.playerIds) {
      if (typeof p !== "string" || !knownPlayers.has(p)) return `${label}: unknown player.`;
      if (seen.has(p)) return `${label}: a player can only be in one group.`;
      seen.add(p);
    }
  }
  return null;
}

/** Group ids (from cards) that have at least one score or pin entered. */
export function scoredGroups(cards: Pick<OutingCard, "group" | "gross" | "pins">[]): Set<string> {
  const out = new Set<string>();
  for (const c of cards) {
    if ([...Object.values(c.gross ?? {}), ...Object.values(c.pins ?? {})].some((v) => v != null)) out.add(c.group);
  }
  return out;
}

/**
 * Assign ids to new groups and check that groups with scores are untouched.
 * Returns the resolved groups, or an error message.
 */
export function resolveGroups(
  previous: OutingGroup[],
  next: GroupInput[],
  scored: Set<string>
): OutingGroup[] | string {
  const byId = new Map(previous.map((g) => [g.id, g]));
  for (const id of scored) {
    const before = byId.get(id);
    const after = next.find((g) => g.id === id);
    if (!before) continue;
    if (!after) return "A group that has scores can't be removed.";
    const same =
      before.playerIds.length === after.playerIds.length &&
      before.playerIds.every((p, i) => after.playerIds[i] === p);
    if (!same) return "A group that has scores can't change its players.";
  }
  for (const g of next) {
    if (g.id && !byId.has(g.id)) return "Unknown group.";
  }
  let n = previous.reduce((max, g) => Math.max(max, Number(g.id.slice(1)) || 0), 0);
  return next.map((g) => ({
    id: g.id ?? "g" + ++n,
    teeTime: g.teeTime ?? "",
    playerIds: [...g.playerIds],
  }));
}

/** Holes sorted by number. */
export function sortedHoles(course: Course) {
  return [...course.holes].sort((a, b) => a.number - b.number);
}

/** Strokes `player` receives on `hole` (0 when the index is unknown). */
export function holeStrokes(player: OutingPlayer | undefined, course: Course, hcpIndex: number) {
  // `|| 0` turns strokes()'s -0 (plus player, no stroke given) into 0.
  return (player && player.index !== null ? strokes(player.index, course, hcpIndex) : 0) || 0;
}

/** WHS course handicap for an index (unknown index → null). */
export function courseHandicap(index: number | null, course: Course): number | null {
  if (index === null) return null;
  return Math.round((index * course.slope) / 113 + course.rating - course.par);
}

export interface OutingStanding {
  id: string;
  /** Sum of (gross or net) over holes played. */
  total: number;
  /** Sum of par over holes played. */
  par: number;
  thru: number;
  groupId: string;
}

/**
 * Individual stroke-play standings across every group, by score to par over
 * holes played (the honest live order — it collapses to total once everyone
 * finishes). Players with nothing entered sort last.
 */
export function outingStandings(outing: Outing, cards: OutingCard[], mode: "gross" | "net"): OutingStanding[] {
  const holes = new Map(outing.course.holes.map((h) => [h.number, h]));
  const players = new Map(outing.players.map((p) => [p.id, p]));
  const rows = new Map<string, OutingStanding>();
  for (const g of outing.groups) {
    for (const id of g.playerIds) rows.set(id, { id, total: 0, par: 0, thru: 0, groupId: g.id });
  }
  for (const card of cards) {
    const hole = holes.get(card.hole);
    if (!hole) continue;
    for (const id of card.players) {
      const gross = card.gross?.[id];
      const row = rows.get(id);
      if (gross == null || !row) continue;
      const score = mode === "net" ? gross - holeStrokes(players.get(id), outing.course, hole.hcpIndex) : gross;
      row.total += score;
      row.par += hole.par;
      row.thru++;
    }
  }
  return [...rows.values()].sort(
    (a, b) =>
      Number(!a.thru) - Number(!b.thru) ||
      a.total - a.par - (b.total - b.par) ||
      b.thru - a.thru ||
      a.id.localeCompare(b.id)
  );
}

/** How many holes a group has completed (every player has a gross). */
export function groupThru(group: OutingGroup, cards: OutingCard[]): number {
  return cards.filter(
    (c) => c.group === group.id && group.playerIds.every((p) => c.gross?.[p] != null)
  ).length;
}

/**
 * Results for the players of one group, from that group's cards. Every player
 * in the group gets an entry (thru 0 when nothing is entered yet).
 */
export function groupResults(
  outing: Pick<Outing, "course" | "players" | "groups">,
  groupId: string,
  cards: Pick<OutingCard, "group" | "hole" | "gross">[]
): Record<string, PlayerResult> {
  const group = outing.groups.find((g) => g.id === groupId);
  if (!group) return {};
  const holes = new Map(outing.course.holes.map((h) => [h.number, h]));
  const players = new Map(outing.players.map((p) => [p.id, p]));
  const out: Record<string, PlayerResult> = {};
  for (const id of group.playerIds) out[id] = { gross: 0, net: 0, par: 0, thru: 0, birdies: 0, eagles: 0 };
  for (const card of cards) {
    const hole = holes.get(card.hole);
    if (card.group !== groupId || !hole) continue;
    for (const id of group.playerIds) {
      const gross = card.gross?.[id];
      if (gross == null) continue;
      const r = out[id];
      r.gross += gross;
      r.net += gross - holeStrokes(players.get(id), outing.course, hole.hcpIndex);
      r.par += hole.par;
      r.thru++;
      if (gross === hole.par - 1) r.birdies++;
      else if (gross <= hole.par - 2) r.eagles++;
    }
  }
  return out;
}
