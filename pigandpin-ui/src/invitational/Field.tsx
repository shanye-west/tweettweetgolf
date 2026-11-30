import { Link, useParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import { days, playerName, strokes, useCards, type Day, type Event, type HoleCard } from "./data";
import { Empty, PageLoading, Panel, SectionTitle } from "./ui";
import { formatToPar, toParClass, useCurrentEvent } from "./helpers";

function tierOf(event: Event, id: string) {
  if (!event.frozen) return null;
  const i = event.roster.findIndex((p) => p.id === id);
  return i < event.roster.length / 2 ? "A" : "B";
}

function partnerOf(event: Event, id: string) {
  const pair = event.pairs.find((p) => p.a === id || p.b === id);
  return pair ? (pair.a === id ? pair.b : pair.a) : null;
}

function TierBadge({ tier }: { tier: "A" | "B" | null }) {
  if (!tier) return null;
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider",
        tier === "A" ? "bg-[var(--brand-primary)] text-white" : "bg-muted text-muted-foreground",
      )}
    >
      Tier {tier}
    </span>
  );
}

/** Golf-style mark around a score: circles under par, squares over. */
function ScoreMark({ gross, par }: { gross: number | null; par: number }) {
  if (gross === null) return <span className="text-muted-foreground/50">·</span>;
  const d = gross - par;
  return (
    <span
      className={cn(
        "inline-flex h-6 w-6 items-center justify-center text-sm font-semibold tabular-nums",
        d <= -2 && "rounded-full bg-red-600 text-white",
        d === -1 && "rounded-full border-2 border-red-600 text-red-700",
        d === 1 && "rounded-sm border border-slate-400",
        d >= 2 && "rounded-sm border-2 border-slate-600",
      )}
    >
      {gross}
    </span>
  );
}

function DayCard({ event, cards, id, day }: { event: Event; cards: HoleCard[]; id: string; day: Day }) {
  const schedule = event.days[day];
  const entrant = event.roster.find((p) => p.id === id)!;
  if (!schedule)
    return (
      <Panel className="p-4 text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">Day {day}</span> · Course pending
      </Panel>
    );
  const holes = [...schedule.course.holes].sort((a, b) => a.number - b.number);
  const rows = holes.map((h) => {
    const gross = cards.find((c) => c.day === day && c.hole === h.number && c.players.includes(id))?.gross[id] ?? null;
    const shots = strokes(entrant.index, schedule.course, h.hcpIndex);
    return { ...h, gross, shots, net: gross === null ? null : gross - shots };
  });
  const played = rows.filter((r) => r.gross !== null);
  const gross = played.reduce((n, r) => n + r.gross!, 0);
  const net = played.reduce((n, r) => n + r.net!, 0);
  const par = played.reduce((n, r) => n + r.par, 0);
  const nines = [rows.slice(0, 9), rows.slice(9)].filter((n) => n.length);

  return (
    <Panel>
      <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div className="min-w-0">
          <div className="font-semibold text-foreground">Day {day}</div>
          <div className="truncate text-xs text-muted-foreground">
            {schedule.course.name} · {schedule.course.tees}
          </div>
        </div>
        {played.length > 0 ? (
          <div className="flex gap-4 text-right">
            <div>
              <div className="text-[0.6rem] font-bold uppercase tracking-wider text-muted-foreground">Gross</div>
              <div className={cn("font-bold tabular-nums", toParClass(gross - par))}>
                {gross} <span className="text-xs font-semibold">({formatToPar(gross - par)})</span>
              </div>
            </div>
            <div>
              <div className="text-[0.6rem] font-bold uppercase tracking-wider text-muted-foreground">Net</div>
              <div className={cn("font-bold tabular-nums", toParClass(net - par))}>
                {net} <span className="text-xs font-semibold">({formatToPar(net - par)})</span>
              </div>
            </div>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Not started</span>
        )}
      </div>
      {played.length > 0 && (
        <div className="space-y-2 px-2 py-3">
          {nines.map((nine, n) => (
            <div key={n} className="grid grid-cols-[2.25rem_repeat(9,1fr)_2.25rem] items-center text-center text-xs">
              <span className="text-left text-[0.6rem] font-bold uppercase text-muted-foreground">{n ? "In" : "Out"}</span>
              {nine.map((h) => (
                <span key={h.number} className="text-[0.6rem] text-muted-foreground">
                  {h.number}
                  {h.shots > 0 && <span className="text-[var(--brand-secondary)]">{"•".repeat(h.shots)}</span>}
                </span>
              ))}
              <span />
              <span />
              {nine.map((h) => (
                <span key={h.number} className="py-0.5">
                  <ScoreMark gross={h.gross} par={h.par} />
                </span>
              ))}
              <span className="text-sm font-bold tabular-nums text-foreground">
                {nine.some((h) => h.gross !== null) ? nine.reduce((s, h) => s + (h.gross ?? 0), 0) : ""}
              </span>
            </div>
          ))}
          <p className="px-1 text-[0.65rem] text-muted-foreground">
            <span className="text-[var(--brand-secondary)]">•</span> handicap stroke received
          </p>
        </div>
      )}
    </Panel>
  );
}

function PlayerPage({ event, id }: { event: Event; id: string }) {
  const { cards } = useCards(event.id);
  const entrant = event.roster.find((p) => p.id === id);
  const partner = partnerOf(event, id);
  return (
    <div className="px-4 py-5">
      <Link to={"/event/" + event.id + "/field"} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> Field
      </Link>
      {!entrant ? (
        <div className="mt-3">
          <Empty title="Player not in this field" />
        </div>
      ) : (
        <>
          <div className="mt-2 flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold text-[var(--brand-primary)]">{entrant.name}</h1>
            <TierBadge tier={tierOf(event, id)} />
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Index {entrant.index}
            {partner && (
              <>
                {" · Partner "}
                <Link to={"/event/" + event.id + "/player/" + partner} className="font-medium text-foreground underline underline-offset-2">
                  {playerName(event, partner)}
                </Link>
              </>
            )}
          </p>
          <div className="mt-4 space-y-3">
            {days.map((d) => (
              <DayCard key={d} event={event} cards={cards} id={id} day={d} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function Field() {
  const { playerId } = useParams();
  const { event, loading } = useCurrentEvent();
  const { player } = useAuth();
  if (loading) return <PageLoading />;
  if (!event)
    return (
      <div className="px-4 py-6">
        <Empty title="The field hasn’t been posted yet" icon={<Users className="h-6 w-6" />} />
      </div>
    );
  if (playerId) return <PlayerPage event={event} id={playerId} />;

  const half = event.frozen ? event.roster.length / 2 : event.roster.length;
  const sections = event.frozen
    ? [
        { title: "Tier A", list: event.roster.slice(0, half) },
        { title: "Tier B", list: event.roster.slice(half) },
      ]
    : [{ title: "Entrants", list: event.roster }];

  return (
    <div className="px-4 py-5">
      <h1 className="px-1 font-display text-2xl font-bold text-[var(--brand-primary)]">Field</h1>
      <p className="px-1 text-sm text-muted-foreground">
        {event.roster.length} players{!event.frozen && " · Tiers set when the field is final"}
      </p>
      {sections.map(({ title, list }) => (
        <div key={title}>
          <SectionTitle aside={<span className="text-xs text-muted-foreground">Index</span>}>{title}</SectionTitle>
          <Panel className="divide-y divide-border/60">
            {list.map((p) => {
              const partner = partnerOf(event, p.id);
              return (
                <Link
                  key={p.id}
                  to={"/event/" + event.id + "/player/" + p.id}
                  className={cn("flex items-center gap-3 px-4 py-3", p.id === player?.id && "bg-amber-50")}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-foreground">{p.name}</div>
                    {partner && (
                      <div className="truncate text-xs text-muted-foreground">with {playerName(event, partner)}</div>
                    )}
                  </div>
                  <span className="tabular-nums text-sm font-semibold text-foreground">{p.index}</span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              );
            })}
          </Panel>
        </div>
      ))}
    </div>
  );
}
