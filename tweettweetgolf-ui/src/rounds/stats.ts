import type { OutingWithId, PlayerResult } from "./data";

export interface PlayerRound {
  outing: OutingWithId;
  /** Undefined when the player is in the round but hasn't scored yet. */
  result?: PlayerResult;
}

/** Every round (from `outings`) the player is in, newest first. */
export function playerRounds(outings: OutingWithId[], playerId: string): PlayerRound[] {
  return outings
    .filter((o) => o.playerIds.includes(playerId))
    .map((outing) => ({ outing, result: outing.results?.[playerId] }))
    .sort((a, b) => b.outing.date.localeCompare(a.outing.date));
}

export interface PlayerStats {
  /** Completed 18-hole rounds. */
  rounds: number;
  /** Average gross over completed rounds (one decimal), or null. */
  average: number | null;
  best: { gross: number; outing: OutingWithId } | null;
  /** Average net score to par over completed rounds (one decimal). */
  netToPar: number | null;
  birdies: number;
  eagles: number;
  /** Gross scores of the last 10 completed rounds, oldest first. */
  trend: { gross: number; outingId: string }[];
}

const done = (r: PlayerRound): r is PlayerRound & { result: PlayerResult } => !!r.result && r.result.thru === 18;
const round1 = (n: number) => Math.round(n * 10) / 10;

export function playerStats(rounds: PlayerRound[]): PlayerStats {
  const finished = rounds.filter(done);
  const n = finished.length;
  let best: PlayerStats["best"] = null;
  for (const r of finished) if (!best || r.result.gross < best.gross) best = { gross: r.result.gross, outing: r.outing };
  return {
    rounds: n,
    average: n ? round1(finished.reduce((s, r) => s + r.result.gross, 0) / n) : null,
    best,
    netToPar: n ? round1(finished.reduce((s, r) => s + r.result.net - r.result.par, 0) / n) : null,
    birdies: rounds.reduce((s, r) => s + (r.result?.birdies ?? 0), 0),
    eagles: rounds.reduce((s, r) => s + (r.result?.eagles ?? 0), 0),
    trend: finished
      .slice(0, 10)
      .reverse()
      .map((r) => ({ gross: r.result.gross, outingId: r.outing.id })),
  };
}
