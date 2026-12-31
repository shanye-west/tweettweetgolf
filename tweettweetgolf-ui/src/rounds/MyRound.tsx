import { Link, Navigate } from "react-router-dom";
import { ChevronRight, Flag, MapPin, Plus } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { GPS_COURSES, openCourseGps, useCourseGpsAvailable } from "../courseGps";
import { Empty, PageLoading, SectionTitle } from "../invitational/ui";
import { formatDate, formatTeeTime, todayIso, useOutings } from "./data";

/** /play — keep score in a round you're in today, or start a new one. */
export default function MyRound() {
  const { player, loading: authLoading } = useAuth();
  const { outings, loading } = useOutings();
  const gpsAvailable = useCourseGpsAvailable();
  if (authLoading || loading) return <PageLoading />;
  if (!player) return <Navigate to="/login" state={{ from: "/play" }} replace />;

  const today = todayIso();
  const live = outings
    .filter((o) => o.status === "live" && o.playerIds.includes(player.id) && o.date <= today)
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <div className="px-4 py-4">
      <h1 className="font-display text-2xl font-extrabold text-[var(--brand-primary)]">Play</h1>

      {live.length > 0 && <SectionTitle>Keep score</SectionTitle>}
      <div className="space-y-2">
        {live.map((o) => {
          const group = o.groups.find((g) => g.playerIds.includes(player.id))!;
          const thru = o.results?.[player.id]?.thru ?? 0;
          return (
            <Link
              key={o.id}
              to={`/rounds/${o.id}/card/${group.id}`}
              className="flex items-center gap-3 rounded-2xl bg-[var(--brand-secondary)] p-4 text-white shadow-md"
            >
              <Flag className="h-5 w-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-lg font-extrabold leading-tight">{o.course.name}</div>
                <div className="truncate text-sm text-white/80">
                  {o.date === today ? "Today" : formatDate(o.date)}
                  {group.teeTime ? ` · ${formatTeeTime(group.teeTime)}` : ""}
                  {thru ? ` · thru ${thru}` : " · not started"}
                </div>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0" />
            </Link>
          );
        })}
      </div>

      <SectionTitle>Start a round</SectionTitle>
      <Link
        to="/rounds/new"
        className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--brand-primary)]/25 bg-card p-4"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-gold)] text-[var(--brand-primary)]">
          <Plus className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">New round</div>
          <div className="text-sm text-muted-foreground">Pick a course, add your group and tee times</div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      </Link>

      {gpsAvailable && (
        <>
          <SectionTitle>Course GPS</SectionTitle>
          <div className="space-y-2">
            {GPS_COURSES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => void openCourseGps(c.id)}
                className="flex w-full items-center gap-3 rounded-2xl border border-border/70 bg-card p-4 text-left shadow-sm"
              >
                <MapPin className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{c.name}</div>
                  <div className="text-sm text-muted-foreground">Hole maps and live yardages</div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        </>
      )}

      {live.length === 0 && (
        <div className="mt-6">
          <Empty title="You're not in a round today">Start one above, or ask whoever set up today's round to add you.</Empty>
        </div>
      )}
    </div>
  );
}
