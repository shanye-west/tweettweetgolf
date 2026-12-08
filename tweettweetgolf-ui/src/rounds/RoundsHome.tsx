import { Link, Navigate } from "react-router-dom";
import { ChevronRight, Clock, Flag, LogIn, MapPin, Plus } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import { Empty, PageLoading } from "../invitational/ui";
import { btnPrimaryCls, formatToPar, toParClass } from "../invitational/helpers";
import { formatDate, formatTeeTime, todayIso, useOutings, type OutingWithId, type PlayerResult } from "./data";

/** "Today", "Yesterday", or "Sat, Dec 6". */
function dayLabel(iso: string, today: string) {
  if (iso === today) return "Today";
  const d = new Date(today + "T12:00:00");
  d.setDate(d.getDate() - 1);
  if (iso === todayIso(d)) return "Yesterday";
  return formatDate(iso);
}

const AVATAR_TONES = [
  "bg-emerald-100 text-emerald-900",
  "bg-amber-100 text-amber-900",
  "bg-sky-100 text-sky-900",
  "bg-rose-100 text-rose-900",
  "bg-violet-100 text-violet-900",
  "bg-lime-100 text-lime-900",
];

function Avatar({ id, name }: { id: string; name: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  const tone = AVATAR_TONES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % AVATAR_TONES.length];
  return (
    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold", tone)}>
      {initials || "?"}
    </span>
  );
}

type Row = { id: string; name: string; r: PlayerResult };

/** Players with at least one hole, best net-to-par first. */
function scoredRows(outing: OutingWithId): Row[] {
  return outing.players
    .map((p) => ({ id: p.id, name: p.name, r: outing.results?.[p.id] }))
    .filter((x): x is Row => !!x.r && x.r.thru > 0)
    .sort((a, b) => a.r.net - a.r.par - (b.r.net - b.r.par) || b.r.thru - a.r.thru || a.r.gross - b.r.gross);
}

function Highlights({ rows }: { rows: Row[] }) {
  const finished = rows.filter((x) => x.r.thru === 18);
  const lowGross = finished.length > 1 ? finished.reduce((a, b) => (b.r.gross < a.r.gross ? b : a)) : undefined;
  const birdies = rows.reduce((n, x) => n + x.r.birdies, 0);
  const eagles = rows.reduce((n, x) => n + x.r.eagles, 0);
  const chips: string[] = [];
  if (lowGross) chips.push(`Low gross · ${lowGross.name.split(" ")[0]} ${lowGross.r.gross}`);
  if (eagles) chips.push(`${eagles} eagle${eagles === 1 ? "" : "s"}`);
  if (birdies) chips.push(`${birdies} birdie${birdies === 1 ? "" : "s"}`);
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-4 pb-3">
      {chips.map((c) => (
        <span key={c} className="rounded-full bg-[var(--brand-gold-light)]/50 px-2.5 py-0.5 text-[0.7rem] font-semibold text-[var(--brand-gold-dark)]">
          {c}
        </span>
      ))}
    </div>
  );
}

function PlayerLine({ row, me, place, live }: { row: Row; me?: string; place: number; live: boolean }) {
  const { r } = row;
  const netDiff = r.net - r.par;
  return (
    <li className={cn("flex items-center gap-3 px-4 py-2", row.id === me && "bg-primary/5")}>
      <Avatar id={row.id} name={row.name} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">
          {place === 1 && <span className="mr-1 text-[var(--brand-gold)] [text-shadow:0_0_1px_var(--brand-gold-dark)]">★</span>}
          {row.name}
        </div>
        <div className="text-xs text-muted-foreground">
          {r.thru < 18 ? (live ? `Thru ${r.thru}` : `${r.thru} holes`) : "18 holes"}
          {r.eagles > 0 && ` · ${r.eagles} eagle${r.eagles === 1 ? "" : "s"}`}
          {r.birdies > 0 && ` · ${r.birdies} birdie${r.birdies === 1 ? "" : "s"}`}
        </div>
      </div>
      <div className="text-right">
        <div className="font-display text-xl font-extrabold leading-none tabular-nums">{r.gross}</div>
        <div className={cn("mt-0.5 text-[0.7rem] font-semibold tabular-nums", toParClass(netDiff))}>
          net {formatToPar(netDiff)}
        </div>
      </div>
    </li>
  );
}

function FeedPost({ outing, me, today }: { outing: OutingWithId; me?: string; today: string }) {
  const live = outing.status === "live";
  const rows = scoredRows(outing);
  const myGroup = me ? outing.groups.find((g) => g.playerIds.includes(me)) : undefined;
  const customName = outing.name && !outing.name.startsWith(outing.course.name + " · ");
  const shown = rows.slice(0, 6);

  return (
    <article
      className={cn(
        "overflow-hidden rounded-2xl bg-card",
        live ? "border-2 border-[var(--brand-secondary)] shadow-md" : "border border-border/70",
      )}
    >
      <Link to={"/rounds/" + outing.id} className="block">
        <header className="flex items-start gap-3 px-4 pb-2 pt-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-muted-foreground">
              {dayLabel(outing.date, today)} · {outing.players.length} player{outing.players.length === 1 ? "" : "s"}
            </div>
            <h3 className="truncate font-display text-lg font-extrabold leading-tight text-[var(--brand-primary)]">
              {customName ? outing.name : outing.course.name}
            </h3>
            <div className="flex items-center gap-1 truncate text-xs text-muted-foreground">
              <MapPin className="h-3 w-3 shrink-0" />
              {customName ? `${outing.course.name} · ` : ""}
              {outing.course.tees}
            </div>
          </div>
          {live ? (
            <span className="flex items-center gap-1.5 rounded-full bg-[var(--brand-secondary)] px-2.5 py-1 text-xs font-bold text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white motion-reduce:animate-none" />
              Live
            </span>
          ) : (
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Final</span>
          )}
        </header>

        {rows.length > 0 ? (
          <>
            <ol className="divide-y divide-border/50 border-t border-border/50">
              {shown.map((row, i) => (
                <PlayerLine key={row.id} row={row} me={me} place={i + 1} live={live} />
              ))}
            </ol>
            {rows.length > shown.length && (
              <div className="px-4 py-2 text-xs font-medium text-muted-foreground">
                +{rows.length - shown.length} more on the leaderboard
              </div>
            )}
            <div className="pt-2">
              <Highlights rows={rows} />
            </div>
          </>
        ) : (
          <ul className="space-y-1 border-t border-border/50 px-4 py-3 text-sm">
            {outing.groups.map((g) => (
              <li key={g.id} className="flex gap-2">
                <span className="flex w-16 shrink-0 items-center gap-1 text-xs font-semibold tabular-nums text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  {g.teeTime ? formatTeeTime(g.teeTime) : "—"}
                </span>
                <span className="min-w-0 truncate">
                  {g.playerIds.map((id) => outing.players.find((p) => p.id === id)?.name ?? id).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Link>

      {live && myGroup && (
        <Link
          to={`/rounds/${outing.id}/card/${myGroup.id}`}
          className="flex items-center justify-between bg-[var(--brand-secondary)] px-4 py-2.5 text-sm font-semibold text-white"
        >
          <span className="flex items-center gap-2">
            <Flag className="h-4 w-4" /> Keep score
          </span>
          <ChevronRight className="h-4 w-4" />
        </Link>
      )}
    </article>
  );
}

/** Home: an activity feed of the group's recent rounds, newest first. */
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
  // Upcoming rounds first (soonest on top), then everything else newest first.
  const upcoming = outings.filter((o) => o.date > today).sort((a, b) => a.date.localeCompare(b.date));
  const feed = outings.filter((o) => o.date <= today);

  return (
    <div className="space-y-3 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold text-[var(--brand-primary)]">Activity</h1>
        <Link to="/rounds/new" className={btnPrimaryCls + " py-2"}>
          <Plus className="h-4 w-4" /> New round
        </Link>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {upcoming.map((o) => (
        <Link
          key={o.id}
          to={"/rounds/" + o.id}
          className="flex items-center gap-3 rounded-2xl border border-dashed border-[var(--brand-primary)]/30 bg-card/60 px-4 py-3"
        >
          <Clock className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{o.course.name}</div>
            <div className="text-xs text-muted-foreground">
              Upcoming · {formatDate(o.date)} · {o.players.length} player{o.players.length === 1 ? "" : "s"}
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
        </Link>
      ))}

      {feed.length === 0 && upcoming.length === 0 ? (
        <Empty title="No rounds yet" icon={<Flag className="h-6 w-6" />}>
          Start one — add your group, then everyone keeps score on their phone and it shows up here.
        </Empty>
      ) : (
        feed.map((o) => <FeedPost key={o.id} outing={o} me={player.id} today={today} />)
      )}
    </div>
  );
}
