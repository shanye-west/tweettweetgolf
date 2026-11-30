import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, ClipboardPen, Flag, LogIn, Medal, Target, Trophy } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import {
  awardTitle,
  days,
  distance,
  groupPlayers,
  pairName,
  pinEntries,
  playerName,
  standings,
  useCards,
  type Day,
  type Event,
  type HoleCard,
} from "./data";
import { Empty, PageLoading, Panel, SectionTitle, Segmented } from "./ui";
import { currentDay, eventBase, eventStatus, formatToPar, positions, toParClass, useCurrentEvent } from "./helpers";

function dateRange(event: Event) {
  const start = new Date(event.start);
  const end = new Date(start.getTime() + 86400000);
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(undefined, o);
  return start.getMonth() === end.getMonth()
    ? fmt(start, { month: "long", day: "numeric" }) + "–" + end.getDate() + ", " + start.getFullYear()
    : fmt(start, { month: "short", day: "numeric" }) + " – " + fmt(end, { month: "short", day: "numeric", year: "numeric" });
}

/** Gold-ruled line of small caps, like "— DECEMBER 20–21, 2026 —" on the invite. */
function GoldRule({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-[var(--brand-gold-light)]">
      <span className="h-px flex-1 bg-[var(--brand-gold)]/70" />
      <span className="font-display text-xs font-semibold tracking-[0.18em]">{children}</span>
      <span className="h-px flex-1 bg-[var(--brand-gold)]/70" />
    </div>
  );
}

/** Forest-green panel with a gilt inner frame — the invite's card stock. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-[radial-gradient(ellipse_at_top,var(--brand-primary-2),var(--brand-primary)_55%,var(--brand-deep))] p-5 text-[var(--brand-cream)] shadow-lg">
      <div className="pointer-events-none absolute inset-1.5 rounded-xl border border-[var(--brand-gold)]/70" />
      <div className="relative">{children}</div>
    </div>
  );
}

function Hero({ event }: { event: Event }) {
  const status = eventStatus(event);
  const day = currentDay(event);
  const schedule = event.days[day];
  return (
    <Frame>
      <div className="text-center">
        {status === "Upcoming" && (
          <img
            src="/images/pigandpin-logo.webp"
            alt="The Pig & Pin Temecula Invitational"
            className="mx-auto mb-4 w-40 rounded-lg bg-[#fdf6e3] p-2.5 shadow-[0_0_0_2px_var(--brand-gold)]"
          />
        )}
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-sm px-3 py-0.5 font-display text-[0.7rem] font-bold tracking-[0.2em] shadow",
            status === "Final" ? "bg-[var(--brand-gold)] text-[var(--brand-deep)]" : "bg-[var(--brand-secondary)] text-[var(--brand-cream)]",
          )}
        >
          {status === "Live" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--brand-cream)]" />}
          {status.toUpperCase()}
        </span>
        <h1 className="mt-2 font-display text-2xl font-bold leading-tight text-[var(--brand-cream)]">{event.name}</h1>
        <div className="mt-2">
          <GoldRule>{dateRange(event).toUpperCase()}</GoldRule>
        </div>
        <p className="mt-2 text-sm text-[var(--brand-cream)]/80">
          {schedule
            ? "Day " + day + " · " + schedule.course.name + " · " + schedule.course.tees
            : event.roster.length + " players · Two days of two-man best ball"}
        </p>
      </div>
    </Frame>
  );
}

function YourCard({ event }: { event: Event }) {
  const { player, user } = useAuth();
  const base = "/event/" + event.id;
  if (!user) {
    if (!event.pairs.length) return null;
    return (
      <Link to="/login" className="mt-3 flex items-center gap-3 rounded-2xl border border-dashed border-border bg-card/60 p-4">
        <LogIn className="h-5 w-5 text-muted-foreground" />
        <span className="flex-1 text-sm text-muted-foreground">Sign in to keep score for your group</span>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </Link>
    );
  }
  const day = currentDay(event);
  const schedule = event.days[day];
  const g = schedule?.groups.findIndex((grp) => !!player && groupPlayers(grp, event.pairs).includes(player.id)) ?? -1;
  if (!schedule || g < 0) return null;
  const group = schedule.groups[g];
  return (
    <Link
      to={base + "/card/" + day + "/" + g}
      className="mt-3 flex items-center gap-4 rounded-2xl border-2 border-[var(--brand-secondary)] bg-card p-4 shadow-sm active:scale-[0.99]"
    >
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-secondary)] text-white">
        <ClipboardPen className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-foreground">
          {schedule.locked ? "View your Day " + day + " card" : "Your Day " + day + " card"}
        </div>
        <div className="truncate text-xs text-muted-foreground">
          Group {g + 1}
          {group.time && " · " + group.time} · {group.pairs.map((p) => pairName(event, p)).join(" vs ")}
        </div>
      </div>
      <ChevronRight className="h-5 w-5 text-muted-foreground" />
    </Link>
  );
}

function Winners({ event }: { event: Event }) {
  const awards = Object.entries(event.awards).filter(([, ids]) => ids.length);
  if (!awards.length) return null;
  return (
    <>
      <SectionTitle>Official winners</SectionTitle>
      <Panel className="divide-y divide-border/70">
        {awards.map(([key, ids]) => (
          <div key={key} className="flex items-center gap-3 px-4 py-3">
            <Medal className="h-5 w-5 shrink-0 text-amber-500" />
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground">{awardTitle(key)}</div>
              <div className="font-semibold text-foreground">
                {ids.map((id) => (key.startsWith("team") ? pairName(event, id) : playerName(event, id))).join(", ")}
              </div>
            </div>
          </div>
        ))}
      </Panel>
    </>
  );
}

type Mode = "indiv" | "team" | "pins";

function Standings({ event, cards }: { event: Event; cards: HoleCard[] }) {
  const { player } = useAuth();
  const scheduled = days.filter((d) => event.days[d]);
  const [mode, setMode] = useState<Mode>("indiv");
  const [scoring, setScoring] = useState<"net" | "gross">("net");
  const [day, setDay] = useState<Day>(currentDay(event));

  const myPair = player ? event.pairs.find((p) => p.a === player.id || p.b === player.id)?.a : undefined;
  const team = mode === "team";
  const rows = mode === "pins" ? [] : standings(event, cards, team ? "team" + day : scoring);
  const holesFor = (ds: Day[]) => ds.reduce((n, d) => n + (event.days[d]?.course.holes.length ?? 0), 0);
  const finalThru = team ? holesFor([day]) : holesFor(days);
  const pos = positions(rows.map((r) => (r.thru ? r.total - r.par : null)));
  const anyScores = rows.some((r) => r.thru);

  return (
    <>
      <SectionTitle>Leaderboard</SectionTitle>
      <div className="space-y-2">
        <Segmented<Mode>
          label="Leaderboard"
          value={mode}
          onChange={setMode}
          options={[
            { value: "indiv", label: "Individual" },
            { value: "team", label: "Pairs" },
            { value: "pins", label: "Pins" },
          ]}
        />
        {mode === "indiv" ? (
          <Segmented
            size="sm"
            label="Scoring"
            value={scoring}
            onChange={setScoring}
            options={[
              { value: "net", label: "Net · 36 holes" },
              { value: "gross", label: "Gross · 36 holes" },
            ]}
          />
        ) : (
          <Segmented<Day>
            size="sm"
            label="Day"
            value={day}
            onChange={setDay}
            options={days.map((d) => ({ value: d, label: "Day " + d + (team ? " · net best ball" : "") }))}
          />
        )}
      </div>

      {mode === "pins" ? (
        <Pins event={event} cards={cards} day={day} />
      ) : !scheduled.length || (team && !event.days[day]) ? (
        <div className="mt-3">
          <Empty title="No scores yet" icon={<Flag className="h-6 w-6" />}>
            Standings go live once groups are out on the course.
          </Empty>
        </div>
      ) : (
        <Panel className="mt-3">
          <div className="grid grid-cols-[2.5rem_1fr_3.5rem_2.75rem] items-center border-b border-border/70 px-3 py-2 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
            <span>Pos</span>
            <span>{team ? "Pair" : "Player"}</span>
            <span className="text-right">To par</span>
            <span className="text-right">Thru</span>
          </div>
          <ol>
            {rows.map((r, i) => {
              const diff = r.total - r.par;
              const mine = team ? r.id === myPair : r.id === player?.id;
              const content = (
                <>
                  <span className="text-sm font-semibold text-muted-foreground">{pos[i] || "—"}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-foreground">
                      {team ? pairName(event, r.id) : playerName(event, r.id)}
                    </span>
                    {r.thru > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {r.total} {team ? "net" : scoring}
                        {r.provisional && " · partner missing"}
                      </span>
                    )}
                  </span>
                  <span className={cn("text-right text-lg font-bold tabular-nums", r.thru ? toParClass(diff) : "text-muted-foreground")}>
                    {r.thru ? formatToPar(diff) : "—"}
                  </span>
                  <span className="text-right text-sm tabular-nums text-muted-foreground">
                    {r.thru ? (r.thru >= finalThru ? "F" : r.thru) : ""}
                    {r.provisional && "*"}
                  </span>
                </>
              );
              const cls = cn(
                "grid grid-cols-[2.5rem_1fr_3.5rem_2.75rem] items-center border-b border-border/50 px-3 py-2.5 last:border-0",
                mine && "bg-amber-50 shadow-[inset_3px_0_0_var(--brand-secondary)]",
              );
              return (
                <li key={r.id}>
                  {team ? (
                    <div className={cls}>{content}</div>
                  ) : (
                    <Link to={"/event/" + event.id + "/player/" + r.id} className={cls}>
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ol>
          {!anyScores && (
            <p className="border-t border-border/70 px-4 py-3 text-center text-xs text-muted-foreground">
              No holes posted yet.
            </p>
          )}
          {rows.some((r) => r.provisional) && (
            <p className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
              * Some holes count only one partner’s score so far.
            </p>
          )}
        </Panel>
      )}
    </>
  );
}

function Pins({ event, cards, day }: { event: Event; cards: HoleCard[]; day: Day }) {
  const schedule = event.days[day];
  const holes = schedule?.course.holes.filter((h) => h.par === 3).sort((a, b) => a.number - b.number) ?? [];
  if (!schedule || !holes.length)
    return (
      <div className="mt-3">
        <Empty title="No par 3s yet" icon={<Target className="h-6 w-6" />}>
          Closest-to-the-pin holes appear once Day {day}’s course is set.
        </Empty>
      </div>
    );
  return (
    <div className="mt-3 space-y-2">
      {holes.map((h) => {
        const entries = pinEntries(cards, day, h.number);
        const leaders = entries.filter((e) => e[1] === entries[0]?.[1]);
        const chasers = entries.slice(leaders.length, leaders.length + 3);
        return (
          <Panel key={h.number} className="flex items-center gap-4 p-4">
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-muted">
              <span className="text-[0.6rem] font-bold uppercase text-muted-foreground">Hole</span>
              <span className="text-lg font-bold leading-none text-foreground">{h.number}</span>
            </div>
            <div className="min-w-0 flex-1">
              {leaders.length ? (
                <>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold text-foreground">
                      {leaders.map(([id]) => playerName(event, id)).join(", ")}
                    </span>
                    <span className="shrink-0 font-bold tabular-nums text-emerald-700">{distance(leaders[0][1])}</span>
                  </div>
                  {chasers.length > 0 && (
                    <div className="truncate text-xs text-muted-foreground">
                      {chasers.map(([id, n]) => playerName(event, id) + " " + distance(n)).join(" · ")}
                    </div>
                  )}
                </>
              ) : (
                <span className="text-sm text-muted-foreground">No one on the green yet</span>
              )}
            </div>
          </Panel>
        );
      })}
    </div>
  );
}

function Upcoming({ event }: { event: Event }) {
  const draw = new Date(Date.parse(event.start) - 48 * 3600000);
  return (
    <>
      <SectionTitle>Format</SectionTitle>
      <Panel className="divide-y divide-border/70">
        {[
          { Icon: Trophy, title: "Individual", text: "36-hole low gross and low net" },
          { Icon: Medal, title: "Pairs", text: "Best net best-ball each day" },
          { Icon: Target, title: "Par 3s", text: "Closest to the pin on every one" },
        ].map(({ Icon, title, text }) => (
          <div key={title} className="flex items-center gap-3 px-4 py-3">
            <Icon className="h-5 w-5 text-[var(--brand-secondary)]" />
            <div>
              <div className="font-semibold text-foreground">{title}</div>
              <div className="text-xs text-muted-foreground">{text}</div>
            </div>
          </div>
        ))}
      </Panel>
      {!event.pairs.length && (
        <p className="mt-3 px-1 text-sm text-muted-foreground">
          Partners are drawn{" "}
          {draw.toLocaleString(undefined, { weekday: "long", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.
        </p>
      )}
    </>
  );
}

export default function Leaderboard() {
  const { event, events, loading, error, eventId } = useCurrentEvent();
  const { cards, error: cardError } = useCards(event?.id);
  const { player } = useAuth();
  const go = useNavigate();

  if (loading) return <PageLoading />;
  if (!event)
    return (
      <div className="px-4 py-6">
        <Frame>
          <div className="py-2 text-center">
            <img
              src="/images/pigandpin-logo.webp"
              alt="The Pig & Pin Temecula Invitational"
              className="mx-auto w-48 rounded-lg bg-[#fdf6e3] p-3 shadow-[0_0_0_2px_var(--brand-gold)]"
            />
            <div className="mt-4">
              <GoldRule>TWO DAYS ON THE COURSE</GoldRule>
            </div>
          </div>
        </Frame>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {error || (eventId ? "That event isn’t available." : "The field hasn’t been posted yet.")}
        </p>
        {player?.isAdmin && (
          <p className="mt-2 text-center">
            <Link to="/admin" className="text-sm font-semibold text-[var(--brand-secondary)]">
              Set up an Invitational →
            </Link>
          </p>
        )}
      </div>
    );

  const started = days.some((d) => event.days[d]);
  return (
    <div className="px-4 py-5">
      <Hero event={event} />
      <YourCard event={event} />
      {cardError && <p role="alert" className="mt-3 text-sm text-red-700">{cardError}</p>}
      <Winners event={event} />
      {started ? <Standings key={event.id} event={event} cards={cards} /> : <Upcoming event={event} />}
      {events.length > 1 && (
        <label className="mt-8 flex items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
          Viewing
          <select
            className="rounded-lg border border-border bg-card px-2 py-1.5 text-sm text-foreground"
            value={event.id}
            onChange={(e) => go(eventBase(e.target.value) || "/")}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} · {new Date(e.start).getFullYear()}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
