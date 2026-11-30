import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight, ClipboardPen, Flag, LogIn, Medal, Target, Trophy, User, Users } from "lucide-react";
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
import { PageLoading, Panel, SectionTitle } from "./ui";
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

/** Each competition has its own colour so the boards never read as the same table. */
const COMPETITIONS: Record<
  Mode,
  { label: string; caption: string; Icon: typeof Trophy; band: string; accent: string; text: string }
> = {
  indiv: {
    label: "Individual",
    caption: "36 holes",
    Icon: User,
    band: "bg-[var(--brand-primary)]",
    accent: "var(--brand-primary)",
    text: "text-[var(--brand-cream)]",
  },
  team: {
    label: "2-Man",
    caption: "Best ball · daily",
    Icon: Users,
    band: "bg-[var(--brand-secondary)]",
    accent: "var(--brand-secondary)",
    text: "text-[var(--brand-cream)]",
  },
  pins: {
    label: "Pins",
    caption: "Every par 3",
    Icon: Target,
    band: "bg-[var(--brand-gold)]",
    accent: "var(--brand-gold-dark)",
    text: "text-[var(--brand-deep)]",
  },
};

function CompetitionPicker({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  return (
    <div role="tablist" aria-label="Competition" className="grid grid-cols-3 gap-2">
      {(Object.keys(COMPETITIONS) as Mode[]).map((m) => {
        const c = COMPETITIONS[m];
        const on = value === m;
        return (
          <button
            key={m}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(m)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-2xl border-2 px-2 py-3 text-center transition-colors",
              on ? cn(c.band, c.text, "border-transparent shadow-md") : "border-border bg-card text-foreground",
            )}
          >
            <c.Icon className="h-5 w-5" style={on ? undefined : { color: c.accent }} />
            <span className="font-display text-sm font-bold leading-none">{c.label}</span>
            <span className={cn("text-[0.65rem] leading-tight", on ? "opacity-80" : "text-muted-foreground")}>
              {c.caption}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Pill toggle that sits inside a coloured board header. */
function BandToggle<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex rounded-full bg-black/20 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 rounded-full px-3 py-1 text-xs font-bold transition-colors",
            value === o.value ? "bg-[var(--brand-cream)] text-[var(--brand-deep)] shadow-sm" : "opacity-85",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function BoardHeader({ mode, title, blurb, children }: { mode: Mode; title: string; blurb: string; children: ReactNode }) {
  const c = COMPETITIONS[mode];
  return (
    <div className={cn(c.band, c.text, "px-4 pb-3 pt-3.5")}>
      <div className="flex items-start gap-3">
        <c.Icon className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-base font-bold leading-tight tracking-wide">{title}</h3>
          <p className="mt-0.5 text-xs opacity-80">{blurb}</p>
        </div>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function Badge({ name, color, className }: { name: string; color: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.65rem] font-bold text-[var(--brand-cream)] ring-2 ring-[var(--card-bg)]",
        className,
      )}
      style={{ backgroundColor: color }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

const COLS = "grid grid-cols-[2.25rem_1fr_3.25rem_2.5rem] items-center gap-x-1";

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
  const accent = COMPETITIONS[mode].accent;
  const course = event.days[day]?.course.name;
  const dayToggle = (
    <BandToggle<Day>
      label="Day"
      value={day}
      onChange={setDay}
      options={days.map((d) => ({ value: d, label: "Day " + d }))}
    />
  );

  return (
    <>
      <SectionTitle>Leaderboards</SectionTitle>
      <CompetitionPicker value={mode} onChange={setMode} />

      <Panel className="mt-3">
        {mode === "indiv" ? (
          <BoardHeader
            mode="indiv"
            title={"Individual · " + (scoring === "net" ? "Low Net" : "Low Gross")}
            blurb={
              scoring === "net"
                ? "Each player’s own net score over both days, 36 holes."
                : "Each player’s own gross score over both days, 36 holes."
            }
          >
            <BandToggle
              label="Scoring"
              value={scoring}
              onChange={setScoring}
              options={[
                { value: "net", label: "Net" },
                { value: "gross", label: "Gross" },
              ]}
            />
          </BoardHeader>
        ) : mode === "team" ? (
          <BoardHeader
            mode="team"
            title={"2-Man Best Ball · Day " + day}
            blurb={"Partners’ better net score on each hole" + (course ? " · " + course : "") + "."}
          >
            {dayToggle}
          </BoardHeader>
        ) : (
          <BoardHeader
            mode="pins"
            title={"Closest to the Pin · Day " + day}
            blurb={"Leader on each par 3" + (course ? " at " + course : "") + "."}
          >
            {dayToggle}
          </BoardHeader>
        )}

        {mode === "pins" ? (
          <Pins event={event} cards={cards} day={day} />
        ) : !scheduled.length || (team && !event.days[day]) ? (
          <div className="px-6 py-10 text-center">
            <Flag className="mx-auto h-6 w-6 text-muted-foreground" />
            <div className="mt-2 font-semibold text-foreground">No scores yet</div>
            <div className="mt-1 text-sm text-muted-foreground">Standings go live once groups are out on the course.</div>
          </div>
        ) : (
          <>
            <div className={cn(COLS, "border-b border-border/70 px-3 py-2 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground")}>
              <span>Pos</span>
              <span>{team ? "Team" : "Player"}</span>
              <span className="text-right">To par</span>
              <span className="text-right">Thru</span>
            </div>
            <ol>
              {rows.map((r, i) => {
                const diff = r.total - r.par;
                const mine = team ? r.id === myPair : r.id === player?.id;
                const pair = team ? event.pairs.find((p) => p.a === r.id) : undefined;
                const members = pair ? [pair.a, pair.b] : [r.id];
                const entrant = event.roster.find((p) => p.id === r.id);
                const content = (
                  <>
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        pos[i] && Number(pos[i].replace("T", "")) <= 3 ? "" : "text-muted-foreground",
                      )}
                      style={pos[i] && Number(pos[i].replace("T", "")) <= 3 ? { color: accent } : undefined}
                    >
                      {pos[i] || "—"}
                    </span>
                    <span className="flex min-w-0 items-center gap-2.5">
                      {team ? (
                        <span className="flex shrink-0 -space-x-2.5">
                          {members.map((id) => (
                            <Badge key={id} name={playerName(event, id)} color={accent} />
                          ))}
                        </span>
                      ) : (
                        <Badge name={playerName(event, r.id)} color={accent} />
                      )}
                      <span className="min-w-0">
                        {team ? (
                          members.map((id) => (
                            <span key={id} className="block truncate text-sm font-semibold leading-tight text-foreground">
                              {playerName(event, id)}
                            </span>
                          ))
                        ) : (
                          <span className="block truncate font-semibold text-foreground">{playerName(event, r.id)}</span>
                        )}
                        <span className="block text-xs text-muted-foreground">
                          {team
                            ? r.thru > 0
                              ? r.total + " net" + (r.provisional ? " · partner missing" : "")
                              : "Not started"
                            : "Index " + (entrant?.index ?? "—") + (r.thru > 0 ? " · " + r.total + " " + scoring : "")}
                        </span>
                      </span>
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
                  COLS,
                  "border-b border-border/50 px-3 last:border-0",
                  team ? "py-3" : "py-2.5",
                  mine && "bg-amber-50",
                );
                const style = mine ? { boxShadow: "inset 4px 0 0 " + accent } : undefined;
                return (
                  <li key={r.id}>
                    {team ? (
                      <div className={cls} style={style}>
                        {content}
                      </div>
                    ) : (
                      <Link to={"/event/" + event.id + "/player/" + r.id} className={cls} style={style}>
                        {content}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>
            {!anyScores && (
              <p className="border-t border-border/70 px-4 py-3 text-center text-xs text-muted-foreground">No holes posted yet.</p>
            )}
            {rows.some((r) => r.provisional) && (
              <p className="border-t border-border/70 px-4 py-2 text-xs text-muted-foreground">
                * Some holes count only one partner’s score so far.
              </p>
            )}
          </>
        )}
      </Panel>
    </>
  );
}

function Pins({ event, cards, day }: { event: Event; cards: HoleCard[]; day: Day }) {
  const schedule = event.days[day];
  const holes = schedule?.course.holes.filter((h) => h.par === 3).sort((a, b) => a.number - b.number) ?? [];
  if (!schedule || !holes.length)
    return (
      <div className="px-6 py-10 text-center">
        <Target className="mx-auto h-6 w-6 text-muted-foreground" />
        <div className="mt-2 font-semibold text-foreground">No par 3s yet</div>
        <div className="mt-1 text-sm text-muted-foreground">They appear once Day {day}’s course is set.</div>
      </div>
    );
  return (
    <ol className="divide-y divide-border/60">
      {holes.map((h) => {
        const entries = pinEntries(cards, day, h.number);
        const leaders = entries.filter((e) => e[1] === entries[0]?.[1]);
        const chasers = entries.slice(leaders.length, leaders.length + 3);
        return (
          <li key={h.number} className="flex items-center gap-4 px-4 py-3">
            <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-[var(--brand-gold)] bg-[var(--brand-cream)]">
              <span className="text-[0.55rem] font-bold uppercase text-[var(--brand-gold-dark)]">Hole</span>
              <span className="text-base font-bold leading-none text-foreground">{h.number}</span>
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
          </li>
        );
      })}
    </ol>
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
