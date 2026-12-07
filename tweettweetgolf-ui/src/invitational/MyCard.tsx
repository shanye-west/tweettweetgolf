import { Link, Navigate } from "react-router-dom";
import { ChevronRight, ClipboardPen, LogIn } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { days, groupPlayers, pairName } from "./data";
import { Empty, PageLoading } from "./ui";
import { currentDay, useCurrentEvent } from "./helpers";

/** Sends a player straight to their foursome's card for the day in play. */
export default function MyCard() {
  const { event, loading } = useCurrentEvent();
  const { player, user, loading: authLoading } = useAuth();
  if (loading || authLoading) return <PageLoading />;

  if (!user)
    return (
      <div className="px-4 py-6">
        <Empty title="Sign in to keep score" icon={<LogIn className="h-6 w-6" />}>
          Anyone in a foursome can enter scores for the group.
          <div className="mt-4">
            <Link to="/login" className="inline-block rounded-xl bg-[var(--brand-primary)] px-5 py-2.5 text-sm font-semibold text-white">
              Sign in
            </Link>
          </div>
        </Empty>
      </div>
    );

  const mine = event
    ? days.flatMap((day) =>
        (event.days[day]?.groups ?? []).flatMap((g, i) =>
          player && groupPlayers(g, event.pairs).includes(player.id) ? [{ day, i, g }] : [],
        ),
      )
    : [];
  const today = event && mine.find((m) => m.day === currentDay(event));
  if (event && today) return <Navigate replace to={"/event/" + event.id + "/card/" + today.day + "/" + today.i} />;

  return (
    <div className="px-4 py-6">
      {!event || !mine.length ? (
        <Empty title="No card for you yet" icon={<ClipboardPen className="h-6 w-6" />}>
          {player
            ? "Your card shows up here once you’re placed in a group."
            : "Your sign-in isn’t linked to a player yet. Ask the organizer to link it."}
        </Empty>
      ) : (
        <div className="space-y-2">
          {mine.map(({ day, i, g }) => (
            <Link
              key={day}
              to={"/event/" + event.id + "/card/" + day + "/" + i}
              className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-sm"
            >
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-foreground">Day {day} · Group {i + 1}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {g.time && g.time + " · "}
                  {g.pairs.map((p) => pairName(event, p)).join(" vs ")}
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
