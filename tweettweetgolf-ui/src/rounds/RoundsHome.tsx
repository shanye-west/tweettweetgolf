import { Link, Navigate } from "react-router-dom";
import { ChevronRight, Flag, LogIn, Plus } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import { Empty, PageLoading, SectionTitle } from "../invitational/ui";
import { btnPrimaryCls } from "../invitational/helpers";
import { formatDate, formatTeeTime, todayIso, useOutings, type OutingWithId } from "./data";

function Row({ outing, me }: { outing: OutingWithId; me?: string }) {
  const mine = me ? outing.groups.find((g) => g.playerIds.includes(me)) : undefined;
  return (
    <Link
      to={"/rounds/" + outing.id}
      className={cn(
        "flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm",
        mine ? "border-[var(--brand-primary)]/40" : "border-border/70",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{outing.name}</div>
        <div className="truncate text-xs text-muted-foreground">
          {formatDate(outing.date)} · {outing.course.name} · {outing.players.length} player{outing.players.length === 1 ? "" : "s"}
          {mine?.teeTime ? " · you " + formatTeeTime(mine.teeTime) : mine ? " · you're in" : ""}
        </div>
      </div>
      {outing.status === "live" ? (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[0.65rem] font-bold uppercase text-emerald-800">Live</span>
      ) : (
        <span className="text-[0.65rem] font-bold uppercase text-muted-foreground">Final</span>
      )}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export default function RoundsHome() {
  const { player, user, loading: authLoading } = useAuth();
  const { outings, loading, error } = useOutings();

  if (authLoading) return <PageLoading />;
  if (!user)
    return (
      <div className="px-4 py-8">
        <Empty title="Tweet Tweet Golf" icon={<Flag className="h-6 w-6" />}>
          Sign in to see the group's rounds and keep score.
          <div className="mt-4">
            <Link to="/login" className={btnPrimaryCls}>
              <LogIn className="h-4 w-4" /> Sign in
            </Link>
          </div>
        </Empty>
      </div>
    );
  if (!player) return <Navigate to="/login" replace />;
  if (loading) return <PageLoading />;

  const today = todayIso();
  const current = outings.filter((o) => o.date === today || (o.status === "live" && o.date > today));
  const past = outings.filter((o) => !current.includes(o));

  return (
    <div className="px-4 py-4">
      <Link to="/rounds/new" className={btnPrimaryCls + " w-full"}>
        <Plus className="h-4 w-4" /> New round
      </Link>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {current.length > 0 && (
        <>
          <SectionTitle>TODAY & UPCOMING</SectionTitle>
          <div className="space-y-2">
            {current.map((o) => (
              <Row key={o.id} outing={o} me={player.id} />
            ))}
          </div>
        </>
      )}

      <SectionTitle>RECENT</SectionTitle>
      {past.length === 0 ? (
        <Empty title="No rounds yet">Start one — add your group, then everyone keeps score on their phone.</Empty>
      ) : (
        <div className="space-y-2">
          {past.map((o) => (
            <Row key={o.id} outing={o} me={player.id} />
          ))}
        </div>
      )}
    </div>
  );
}
