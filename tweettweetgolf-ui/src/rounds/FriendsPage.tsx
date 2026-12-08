import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { formatIndex } from "../api/members";
import { Empty, PageLoading, Panel } from "../invitational/ui";
import { Avatar } from "./Avatar";
import { formatDate, usePlayers, useOutings } from "./data";
import { playerRounds, playerStats } from "./stats";

/** /friends — everyone in the group, with their index and form. */
export default function FriendsPage() {
  const { player: me } = useAuth();
  const players = usePlayers();
  const { outings, loading } = useOutings();
  if (!players || loading) return <PageLoading />;

  const rows = players.map((p) => {
    const rounds = playerRounds(outings, p.id);
    return { p, stats: playerStats(rounds), last: rounds.find((r) => (r.result?.thru ?? 0) > 0) };
  });
  // You first, then whoever played most recently.
  rows.sort(
    (a, b) =>
      Number(b.p.id === me?.id) - Number(a.p.id === me?.id) ||
      (b.last?.outing.date ?? "").localeCompare(a.last?.outing.date ?? "") ||
      (a.p.displayName ?? a.p.id).localeCompare(b.p.displayName ?? b.p.id),
  );

  return (
    <div className="px-4 py-4">
      <h1 className="font-display text-2xl font-extrabold text-[var(--brand-primary)]">Friends</h1>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {players.length} golfer{players.length === 1 ? "" : "s"} in the group
      </p>
      {rows.length === 0 ? (
        <div className="mt-4">
          <Empty title="Nobody here yet">Friends show up once they create an account.</Empty>
        </div>
      ) : (
        <Panel className="mt-4">
          <ul className="divide-y divide-border/60">
            {rows.map(({ p, stats, last }) => {
              const name = p.displayName ?? p.id;
              return (
                <li key={p.id}>
                  <Link to={p.id === me?.id ? "/me" : "/friends/" + p.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar id={p.id} name={name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">
                        {name}
                        {p.id === me?.id && <span className="ml-1.5 text-xs font-medium text-muted-foreground">You</span>}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {last ? `Last played ${formatDate(last.outing.date)}` : "No rounds yet"}
                        {stats.average != null && ` · avg ${stats.average}`}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-lg font-extrabold leading-none tabular-nums">
                        {p.handicapIndex == null ? "–" : formatIndex(p.handicapIndex)}
                      </div>
                      <div className="mt-0.5 text-[0.65rem] text-muted-foreground">Index</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
    </div>
  );
}
