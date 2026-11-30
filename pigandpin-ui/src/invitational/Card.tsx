import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, updateDoc, FieldPath } from "firebase/firestore";
import { AlertTriangle, ChevronLeft, CloudUpload, Eye, Lock, Target, Trophy } from "lucide-react";
import { db } from "../firebase";
import { useAuth } from "../contexts/AuthContext";
import { cn } from "../lib/utils";
import {
  cardId,
  days,
  distance,
  groupPlayers,
  manage,
  pinEntries,
  playerName,
  useCards,
  useEvents,
  type Day,
  type Event,
  type HoleCard,
} from "./data";
import { Empty, PageLoading, Panel, SectionTitle, Segmented } from "./ui";
import ScoreGrid from "./ScoreGrid";

type SavePin = (hole: number, id: string, inches: number | null) => void;

/**
 * One par 3. Shows the leader across every group; the group posts a distance
 * only when one of them beats (or ties) it — nobody else needs to enter one.
 */
function PinHole({
  event,
  day,
  hole,
  card,
  cards,
  players,
  editable,
  save,
}: {
  event: Event;
  day: Day;
  hole: number;
  card: HoleCard | undefined;
  cards: HoleCard[];
  players: string[];
  editable: boolean;
  save: SavePin;
}) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("");
  const [feet, setFeet] = useState("");
  const [inch, setInch] = useState("");

  const entries = pinEntries(cards, day, hole);
  const best = entries[0]?.[1] ?? null;
  const leaders = entries.filter((e) => e[1] === best);
  const ours = card
    ? Object.entries(card.pins).filter((e): e is [string, number] => e[1] !== null)
    : [];
  const weLead = leaders.some(([id]) => players.includes(id));

  const inches = feet || inch ? Number(feet || 0) * 12 + Number(inch || 0) : null;
  const badInch = Number(inch) > 11;
  const notCloser = inches !== null && best !== null && inches > best;
  const canPost = !!who && inches !== null && inches >= 0 && !badInch && !notCloser;

  function reset() {
    setOpen(false);
    setWho("");
    setFeet("");
    setInch("");
  }

  return (
    <Panel>
      <div className="flex items-center gap-4 p-4">
        <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-muted">
          <span className="text-[0.6rem] font-bold uppercase text-muted-foreground">Hole</span>
          <span className="text-lg font-bold leading-none text-foreground">{hole}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
            {weLead ? "Your group has it" : "Closest so far"}
          </div>
          {best !== null ? (
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-semibold text-foreground">
                {leaders.map(([id]) => playerName(event, id)).join(", ")}
              </span>
              <span className="shrink-0 font-bold tabular-nums text-emerald-700">{distance(best)}</span>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground">Nobody yet — first one on the green takes it</div>
          )}
        </div>
        {weLead && <Trophy className="h-5 w-5 shrink-0 text-amber-500" />}
      </div>

      {ours.length > 0 && (
        <div className="space-y-1 border-t border-border/60 px-4 py-2">
          {ours.map(([id, n]) => (
            <div key={id} className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Posted by this group: <span className="font-medium text-foreground">{playerName(event, id)}</span> ·{" "}
                {distance(n)}
              </span>
              {editable && (
                <button
                  className="text-xs font-semibold text-red-700"
                  onClick={() => {
                    if (confirm("Remove " + playerName(event, id) + "’s distance on hole " + hole + "?"))
                      save(hole, id, null);
                  }}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {editable && card && !open && (
        <button
          onClick={() => setOpen(true)}
          className="flex w-full items-center justify-center gap-2 border-t border-border/60 py-3 text-sm font-semibold text-[var(--brand-secondary)]"
        >
          <Target className="h-4 w-4" />
          {best === null ? "Post a distance" : "Someone closer? Post it"}
        </button>
      )}

      {editable && card && open && (
        <form
          className="space-y-3 border-t border-border/60 bg-muted/40 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canPost) return;
            save(hole, who, inches);
            reset();
          }}
        >
          <div>
            <div className="mb-1.5 text-xs font-semibold text-muted-foreground">Who’s closest in your group?</div>
            <div className="grid grid-cols-2 gap-2">
              {players.map((id) => (
                <button
                  type="button"
                  key={id}
                  onClick={() => setWho(id)}
                  aria-pressed={who === id}
                  className={cn(
                    "truncate rounded-xl border px-3 py-2.5 text-sm font-semibold",
                    who === id
                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                      : "border-border bg-card text-foreground",
                  )}
                >
                  {playerName(event, id)}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: "Feet", value: feet, set: setFeet },
              { label: "Inches", value: inch, set: setInch },
            ].map(({ label, value, set }) => (
              <label key={label} className="block">
                <span className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</span>
                <input
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={value}
                  onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 3))}
                  className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-center text-lg font-bold tabular-nums text-foreground"
                  placeholder="0"
                />
              </label>
            ))}
          </div>
          {badInch && <p className="text-xs font-medium text-red-700">Inches should be 0–11.</p>}
          {notCloser && (
            <p className="text-xs font-medium text-amber-700">
              That’s not closer than {distance(best!)} — no need to post it.
            </p>
          )}
          <div className="flex gap-2">
            <button type="button" onClick={reset} className="flex-1 rounded-xl border border-border bg-card py-2.5 text-sm font-semibold text-foreground">
              Cancel
            </button>
            <button
              disabled={!canPost}
              className="flex-1 rounded-xl bg-[var(--brand-primary)] py-2.5 text-sm font-semibold text-white disabled:opacity-40"
            >
              Post {inches !== null && !badInch ? distance(inches) : "distance"}
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function StatusBanner({
  error,
  locked,
  pending,
  editable,
  netView,
}: {
  error: string;
  locked: boolean;
  pending: boolean;
  editable: boolean;
  netView: boolean;
}) {
  const muted = "bg-muted text-muted-foreground border-border";
  const state = error
    ? { tone: "bg-red-50 text-red-800 border-red-200", Icon: AlertTriangle, text: error }
    : locked
      ? { tone: muted, Icon: Lock, text: "This day is locked — scores are final" }
      : pending
        ? { tone: "bg-amber-50 text-amber-800 border-amber-200", Icon: CloudUpload, text: "Saved on this phone — syncing when you have signal" }
        : !editable
          ? { tone: muted, Icon: Eye, text: "View only — sign in as a player in this group to keep score" }
          : netView
            ? { tone: muted, Icon: Eye, text: "Showing net — switch to Gross to enter scores" }
            : null;
  if (!state) return null;
  const { tone, Icon, text } = state;
  return (
    <div role="status" className={cn("mt-3 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium", tone)}>
      <Icon className="h-4 w-4 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

export default function Card() {
  const { eventId, day: dayParam, group: groupParam } = useParams();
  const day = dayParam as Day,
    groupIndex = Number(groupParam);
  const { events, error, loading } = useEvents();
  const event = events.find((e) => e.id === eventId),
    schedule = event?.days[day],
    group = schedule?.groups[groupIndex];
  const { cards, pending, error: readError } = useCards(eventId);
  const { player } = useAuth();
  const [netView, setNetView] = useState(false),
    [writeError, setError] = useState("");

  if (loading) return <PageLoading />;
  if (!event || !days.includes(day) || !schedule || !group)
    return (
      <div className="px-4 py-6">
        <Empty title="Scorecard unavailable">{error}</Empty>
      </div>
    );

  const byHole = new Map(
    cards.filter((c) => c.day === day && c.group === groupIndex).map((c) => [c.hole, c]),
  );
  const pinHoles = schedule.course.holes
    .filter((h) => h.par === 3)
    .map((h) => h.number)
    .sort((a, b) => a - b);
  const players = groupPlayers(group, event.pairs);
  const member = !!player && players.includes(player.id);
  const editable = !schedule.locked && (member || !!player?.isAdmin);

  function save(hole: number, field: "pins" | "gross", id: string, value: number | null) {
    if (!event || !editable || !byHole.has(hole)) return;
    setError("");
    const write = member
      ? updateDoc(
          doc(db, "invitationals", event.id, "cards", cardId(day, groupIndex, hole)),
          new FieldPath(field, id),
          value,
        )
      : manage({
          eventId: event.id,
          revision: event.revision,
          action: "override",
          field,
          day,
          group: groupIndex,
          hole,
          player: id,
          value,
        });
    void write.catch((e: Error) => setError("Couldn’t save — " + e.message));
  }

  return (
    <div className="py-4">
      <div className="px-4">
        <Link to={"/event/" + event.id + "/groups"} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
          <ChevronLeft className="h-4 w-4" /> Groups
        </Link>
        <div className="mt-1 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-bold leading-tight text-[var(--brand-primary)]">
              Day {day} · Group {groupIndex + 1}
            </h1>
            <p className="truncate text-sm text-muted-foreground">
              {schedule.course.name} · {schedule.course.tees}
              {group.time && " · " + group.time}
            </p>
          </div>
          <div className="w-36 shrink-0">
            <Segmented
              size="sm"
              label="Scores shown"
              value={netView ? "net" : "gross"}
              onChange={(v) => setNetView(v === "net")}
              options={[
                { value: "gross", label: "Gross" },
                { value: "net", label: "Net" },
              ]}
            />
          </div>
        </div>
        <StatusBanner
          error={readError || writeError}
          locked={schedule.locked}
          pending={pending}
          editable={editable}
          netView={netView}
        />
      </div>

      <div className="mt-3 px-2">
        <ScoreGrid
          event={event}
          schedule={schedule}
          group={group}
          cards={byHole}
          editable={editable}
          netView={netView}
          save={(hole, id, score) => save(hole, "gross", id, score)}
        />
      </div>

      {pinHoles.length > 0 && (
        <div className="px-4">
          <SectionTitle>Closest to the pin</SectionTitle>
          {editable && (
            <p className="-mt-1 mb-2 px-1 text-xs text-muted-foreground">
              Only post a distance if someone in your group beats the current leader.
            </p>
          )}
          <div className="space-y-2">
            {pinHoles.map((h) => (
              <PinHole
                key={h}
                event={event}
                day={day}
                hole={h}
                card={byHole.get(h)}
                cards={cards}
                players={players}
                editable={editable}
                save={(hole, id, v) => save(hole, "pins", id, v)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
