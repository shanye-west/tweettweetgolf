import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { formatIndex } from "../api/members";
import { formatToPar } from "../invitational/helpers";
import { Empty, PageLoading, Panel, SectionTitle } from "../invitational/ui";
import { Avatar } from "./Avatar";
import { PlayerRoundRow } from "./PlayerRoundRow";
import { todayIso, usePlayers, useOutings } from "./data";
import { playerRounds, playerStats, type PlayerStats } from "./stats";
import type { PlayerDoc } from "../types";

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 text-center">
      <div className="font-display text-xl font-extrabold tabular-nums">{value ?? "–"}</div>
      <div className="text-[0.7rem] text-white/70">{label}</div>
    </div>
  );
}

/** Bars of the last few 18-hole scores; lower is better, so shorter bars are better rounds. */
function Trend({ trend }: { trend: PlayerStats["trend"] }) {
  if (trend.length < 2) return null;
  const lo = Math.min(...trend.map((t) => t.gross)) - 4;
  const hi = Math.max(...trend.map((t) => t.gross));
  const best = Math.min(...trend.map((t) => t.gross));
  return (
    <>
      <SectionTitle aside={<span className="text-xs text-muted-foreground">Last {trend.length} rounds</span>}>Scoring trend</SectionTitle>
      <Panel className="px-4 pb-3 pt-4">
        <div className="flex h-28 items-end gap-1.5" role="img" aria-label={"Recent scores: " + trend.map((t) => t.gross).join(", ")}>
          {trend.map((t) => (
            <Link key={t.outingId} to={"/rounds/" + t.outingId} className="flex h-full flex-1 flex-col justify-end text-center">
              <span className="mb-1 text-[0.65rem] font-semibold tabular-nums text-muted-foreground">{t.gross}</span>
              <span
                className={
                  "block rounded-t-md " + (t.gross === best ? "bg-[var(--brand-gold)]" : "bg-[var(--brand-secondary)]/80")
                }
                style={{ height: `${Math.max(8, ((t.gross - lo) / (hi - lo || 1)) * 100)}%` }}
              />
            </Link>
          ))}
        </div>
      </Panel>
    </>
  );
}

/** A player's profile: who they are, their numbers, and their rounds. */
export function PlayerProfileView({ player, actions }: { player: PlayerDoc; actions?: ReactNode }) {
  const { outings, loading } = useOutings();
  const name = player.displayName ?? player.id;
  if (loading) return <PageLoading />;
  const rounds = playerRounds(outings, player.id);
  const stats = playerStats(rounds);
  const today = todayIso();
  const live = rounds.filter((r) => r.outing.status === "live" && (r.result?.thru ?? 0) > 0);
  const upcoming = rounds.filter((r) => r.outing.date > today && !live.includes(r)).reverse();
  const history = rounds.filter((r) => !live.includes(r) && !upcoming.includes(r));

  return (
    <div className="pb-6">
      <section className="bg-[var(--brand-primary)] px-4 pb-5 pt-6 text-white">
        <div className="flex items-center gap-4">
          <Avatar id={player.id} name={name} size="lg" className="ring-4 ring-white/10" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-extrabold leading-tight">{name}</h1>
            <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-gold)] px-2.5 py-0.5 text-sm font-bold text-[var(--brand-primary)]">
              Index {player.handicapIndex == null ? "not set" : formatIndex(player.handicapIndex)}
            </div>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-4 gap-2 border-t border-white/10 pt-4">
          <Stat label="Rounds" value={stats.rounds} />
          <Stat label="Average" value={stats.average} />
          <Stat label="Best" value={stats.best?.gross} />
          <Stat label="Avg net" value={stats.netToPar == null ? null : formatToPar(stats.netToPar)} />
        </div>
        {actions && <div className="mt-4">{actions}</div>}
      </section>

      <div className="px-4">
        {live.length > 0 && (
          <>
            <SectionTitle>Playing now</SectionTitle>
            <Panel>
              <ul className="divide-y divide-border/60">
                {live.map((r) => (
                  <li key={r.outing.id}>
                    <PlayerRoundRow round={r} playerId={player.id} />
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}

        {upcoming.length > 0 && (
          <>
            <SectionTitle>Up next</SectionTitle>
            <Panel>
              <ul className="divide-y divide-border/60">
                {upcoming.map((r) => (
                  <li key={r.outing.id}>
                    <PlayerRoundRow round={r} playerId={player.id} />
                  </li>
                ))}
              </ul>
            </Panel>
          </>
        )}

        <Trend trend={stats.trend} />

        <SectionTitle
          aside={
            stats.birdies + stats.eagles > 0 ? (
              <span className="text-xs text-muted-foreground">
                {stats.birdies} birdie{stats.birdies === 1 ? "" : "s"}
                {stats.eagles ? `, ${stats.eagles} eagle${stats.eagles === 1 ? "" : "s"}` : ""}
              </span>
            ) : undefined
          }
        >
          Latest rounds
        </SectionTitle>
        {history.length === 0 ? (
          <Empty title="No rounds yet">Rounds show up here once {name.split(" ")[0]} plays one with the group.</Empty>
        ) : (
          <Panel>
            <ul className="divide-y divide-border/60">
              {history.slice(0, 20).map((r) => (
                <li key={r.outing.id}>
                  <PlayerRoundRow round={r} playerId={player.id} />
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </div>
  );
}

/** /friends/:playerId */
export default function FriendProfilePage() {
  const { playerId } = useParams();
  const players = usePlayers();
  if (!players) return <PageLoading />;
  const player = players.find((p) => p.id === playerId);
  return (
    <>
      <div className="bg-[var(--brand-primary)] px-4 pt-3">
        <Link to="/friends" className="inline-flex items-center gap-1 text-sm font-medium text-white/80">
          <ChevronLeft className="h-4 w-4" /> Friends
        </Link>
      </div>
      {player ? (
        <PlayerProfileView player={player} />
      ) : (
        <div className="px-4 py-6">
          <Empty title="Player not found" />
        </div>
      )}
    </>
  );
}

