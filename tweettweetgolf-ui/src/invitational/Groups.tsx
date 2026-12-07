import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Clock, Lock, UsersRound } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import { days, groupPlayers, playerName, type Day } from "./data";
import { Empty, PageLoading, Panel, SectionTitle, Segmented } from "./ui";
import { currentDay, useCurrentEvent } from "./helpers";

export default function Groups() {
  const { event, loading } = useCurrentEvent();
  const { player } = useAuth();
  const [picked, setDay] = useState<Day | null>(null);
  if (loading) return <PageLoading />;
  if (!event)
    return (
      <div className="px-4 py-6">
        <Empty title="No event yet" icon={<UsersRound className="h-6 w-6" />} />
      </div>
    );
  const day = picked ?? currentDay(event);
  const schedule = event.days[day];
  const pairOf = (a: string) => event.pairs.find((p) => p.a === a);

  return (
    <div className="px-4 py-5">
      <h1 className="px-1 font-display text-2xl font-bold text-[var(--brand-primary)]">Groups</h1>
      <div className="mt-3">
        <Segmented<Day>
          label="Day"
          value={day}
          onChange={setDay}
          options={days.map((d) => ({ value: d, label: "Day " + d }))}
        />
      </div>

      {!schedule ? (
        <div className="mt-3">
          <Empty title={"Day " + day + " groups aren’t set yet"} icon={<Clock className="h-6 w-6" />}>
            {event.pairs.length ? "Check back once tee times are posted." : "Partners are drawn first."}
          </Empty>
        </div>
      ) : (
        <>
          <div className="mt-3 flex items-center justify-between px-1 text-sm">
            <span className="font-semibold text-foreground">
              {schedule.course.name} <span className="font-normal text-muted-foreground">· {schedule.course.tees}</span>
            </span>
            {schedule.locked && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="h-3 w-3" /> Final
              </span>
            )}
          </div>
          <div className="mt-2 space-y-2">
            {schedule.groups.map((g, i) => {
              const mine = !!player && groupPlayers(g, event.pairs).includes(player.id);
              return (
                <Link
                  key={i}
                  to={"/event/" + event.id + "/card/" + day + "/" + i}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-sm active:scale-[0.99]",
                    mine ? "border-2 border-[var(--brand-secondary)]" : "border-border/70",
                  )}
                >
                  <div className="w-16 shrink-0">
                    <div className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
                      Group {i + 1}
                    </div>
                    <div className="text-base font-bold tabular-nums text-foreground">{g.time || "—"}</div>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5 border-l border-border/70 pl-3">
                    {g.pairs.map((a) => {
                      const pair = pairOf(a);
                      return (
                        <div key={a} className="truncate text-sm text-foreground">
                          {pair ? playerName(event, pair.a) + " & " + playerName(event, pair.b) : a}
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    {mine && (
                      <span className="rounded-full bg-[var(--brand-secondary)] px-2 py-0.5 text-[0.6rem] font-bold uppercase tracking-wider text-white">
                        You
                      </span>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      {event.pairs.length > 0 && (
        <>
          <SectionTitle aside={<span className="text-xs text-muted-foreground">Tier A & Tier B</span>}>
            Partners
          </SectionTitle>
          <Panel className="divide-y divide-border/60">
            {event.pairs.map((p, i) => {
              const mine = !!player && (p.a === player.id || p.b === player.id);
              return (
                <div key={p.a} className={cn("flex items-center gap-3 px-4 py-2.5", mine && "bg-amber-50")}>
                  <span className="w-6 text-xs font-semibold tabular-nums text-muted-foreground">{i + 1}</span>
                  <Link to={"/event/" + event.id + "/player/" + p.a} className="flex-1 truncate text-sm font-medium text-foreground">
                    {playerName(event, p.a)}
                  </Link>
                  <span className="text-muted-foreground">&</span>
                  <Link to={"/event/" + event.id + "/player/" + p.b} className="flex-1 truncate text-right text-sm font-medium text-foreground">
                    {playerName(event, p.b)}
                  </Link>
                </div>
              );
            })}
          </Panel>
        </>
      )}
    </div>
  );
}
