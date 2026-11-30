import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { collection, onSnapshot } from "firebase/firestore";
import {
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardPen,
  ExternalLink,
  Lock,
  LockOpen,
  MapPin,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { db } from "../firebase";
import { useToast } from "../contexts/ToastContext";
import { cn } from "../lib/utils";
import {
  awardTitle,
  days,
  distance,
  manage,
  pairName,
  pinEntries,
  playerName,
  standings,
  titles,
  useCards,
  useEvents,
  type Day,
  type Entrant,
  type Event,
  type Group,
  type HoleCard,
} from "./data";
import { Empty, PageLoading, Panel, SectionTitle } from "./ui";
import { btnCls, btnPrimaryCls, eventStatus, formatToPar, inputCls } from "./helpers";

type Directory = { id: string; label: string }[];
type Save = (fields: Record<string, unknown>, done?: string) => Promise<void>;

function useDirectory(path: string) {
  const [rows, setRows] = useState<Directory>([]),
    [error, setError] = useState("");
  useEffect(
    () =>
      onSnapshot(
        collection(db, path),
        (snapshot) =>
          setRows(
            snapshot.docs
              .map((d) => ({
                id: d.id,
                label:
                  d.get("displayName") ||
                  [d.get("name"), d.get("tees")].filter(Boolean).join(" · ") ||
                  d.id,
              }))
              .sort((a, b) => a.label.localeCompare(b.label)),
          ),
        (e) => setError(e.message),
      ),
    [path],
  );
  return { rows, error };
}

function localTime(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-muted-foreground">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[0.7rem] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" }) {
  return (
    <p
      className={cn(
        "rounded-xl border px-3 py-2 text-sm",
        tone === "warn" ? "border-amber-200 bg-amber-50 text-amber-800" : "border-border bg-muted text-muted-foreground",
      )}
    >
      {children}
    </p>
  );
}

/* ---------- Step 1: event and field ---------- */

function Roster({ event, save }: { event?: Event; save: Save }) {
  const { rows, error } = useDirectory("players");
  const [name, setName] = useState(event?.name ?? "Pig & Pin Golf Invitational"),
    [start, setStart] = useState(event ? localTime(event.start) : "");
  const [roster, setRoster] = useState<Entrant[]>(event?.roster ?? []),
    [next, setNext] = useState(""),
    [index, setIndex] = useState("");
  const [freeze, setFreeze] = useState(false);
  // Stable sort: players with equal indexes keep their order, which "Move up" sets.
  const sorted = [...roster].sort((a, b) => a.index - b.index);
  const half = sorted.length / 2;
  const even = sorted.length >= 2 && sorted.length % 2 === 0;
  const cutoffTie = even && sorted[half - 1].index === sorted[half].index;

  function move(id: string) {
    const i = sorted.findIndex((p) => p.id === id);
    [sorted[i - 1], sorted[i]] = [sorted[i], sorted[i - 1]];
    setRoster(sorted);
  }

  return (
    <div className="space-y-4">
      {error && <Note tone="warn">{error}</Note>}
      <Panel className="space-y-3 p-4">
        <Field label="Event name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Tournament start" hint="Your local time. Partners can be published from 48 hours before.">
          <input className={inputCls} type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
      </Panel>

      <div>
        <SectionTitle aside={<span className="text-xs text-muted-foreground">{sorted.length} players</span>}>
          Field
        </SectionTitle>
        <Panel>
          <form
            className="grid grid-cols-[1fr_5.5rem_auto] items-end gap-2 border-b border-border/70 bg-muted/40 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const row = rows.find((r) => r.id === next);
              if (row && index !== "") {
                setRoster([...sorted, { id: next, name: row.label, index: Number(index) }]);
                setNext("");
                setIndex("");
              }
            }}
          >
            <Field label="Player">
              <select required className={inputCls} value={next} onChange={(e) => setNext(e.target.value)}>
                <option value="">Select…</option>
                {rows
                  .filter((r) => !roster.some((p) => p.id === r.id))
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Index">
              <input
                required
                className={inputCls}
                type="number"
                step="0.1"
                inputMode="decimal"
                placeholder="12.4"
                value={index}
                onChange={(e) => setIndex(e.target.value)}
              />
            </Field>
            <button className={btnPrimaryCls} aria-label="Add to field">
              <Plus className="h-4 w-4" />
            </button>
          </form>
          <p className="px-4 pt-2 text-[0.7rem] text-muted-foreground">
            Plus handicaps are negative (e.g. −2.0). Not in the list? Add them in the{" "}
            <Link to="/admin/players" className="underline">
              player directory
            </Link>
            .
          </p>
          {sorted.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">No players yet.</p>
          ) : (
            <ol className="mt-2">
              {sorted.map((p, i) => (
                <li key={p.id}>
                  {even && i === half && (
                    <div className="flex items-center gap-2 px-4 py-1.5 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
                      <span className="h-px flex-1 bg-border" /> Tier B <span className="h-px flex-1 bg-border" />
                    </div>
                  )}
                  {even && i === 0 && (
                    <div className="px-4 pb-1 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">Tier A</div>
                  )}
                  <div className="flex items-center gap-3 border-t border-border/50 px-4 py-2">
                    <span className="w-5 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{p.name}</span>
                    <span className="text-sm font-semibold tabular-nums text-foreground">{p.index}</span>
                    {i > 0 && sorted[i - 1].index === p.index ? (
                      <button type="button" onClick={() => move(p.id)} className="rounded-lg p-1.5 text-muted-foreground" aria-label={"Move " + p.name + " up"}>
                        <ArrowUp className="h-4 w-4" />
                      </button>
                    ) : (
                      <span className="w-7" />
                    )}
                    <button
                      type="button"
                      onClick={() => setRoster(roster.filter((r) => r.id !== p.id))}
                      className="rounded-lg p-1.5 text-red-700"
                      aria-label={"Remove " + p.name}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
        {cutoffTie && (
          <div className="mt-2">
            <Note tone="warn">Two players tie at the Tier A/B cutoff. Use the ↑ arrow to set who’s in Tier A.</Note>
          </div>
        )}
        {sorted.length > 0 && !even && (
          <div className="mt-2">
            <Note>An even number of players is needed to freeze the field.</Note>
          </div>
        )}
      </div>

      <Panel className="space-y-3 p-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={freeze} disabled={!even} onChange={(e) => setFreeze(e.target.checked)} />
          <span className="text-sm">
            <span className="font-semibold text-foreground">Freeze the field</span>
            <span className="block text-xs text-muted-foreground">
              Locks handicap indexes and tiers for the partner draw. This can’t be undone.
            </span>
          </span>
        </label>
        <button
          className={cn(btnPrimaryCls, "w-full")}
          disabled={!name.trim() || !start || (freeze && !even)}
          onClick={() => {
            if (freeze && !confirm("Freeze the field? Indexes and tiers can’t be changed afterwards.")) return;
            void save(
              { action: "roster", name, start: new Date(start).toISOString(), roster: sorted, freeze },
              freeze ? "Field frozen" : "Field saved",
            );
          }}
        >
          {event ? (freeze ? "Save and freeze field" : "Save field") : freeze ? "Create and freeze" : "Create event"}
        </button>
      </Panel>
    </div>
  );
}

function FrozenField({ event }: { event: Event }) {
  const half = event.roster.length / 2;
  return (
    <div className="space-y-3">
      <Note>
        <Lock className="mr-1 inline h-3.5 w-3.5" /> The field is frozen. Indexes and tiers are fixed.
      </Note>
      {[
        { title: "Tier A", list: event.roster.slice(0, half) },
        { title: "Tier B", list: event.roster.slice(half) },
      ].map(({ title, list }) => (
        <div key={title}>
          <SectionTitle>{title}</SectionTitle>
          <Panel className="divide-y divide-border/60">
            {list.map((p) => (
              <div key={p.id} className="flex justify-between px-4 py-2 text-sm">
                <span className="font-medium text-foreground">{p.name}</span>
                <span className="tabular-nums text-muted-foreground">{p.index}</span>
              </div>
            ))}
          </Panel>
        </div>
      ))}
    </div>
  );
}

/* ---------- Step 2: partner draw ---------- */

function Draw({ event, save }: { event: Event; save: Save }) {
  const half = event.roster.length / 2;
  const [partners, setPartners] = useState<Record<string, string>>({}),
    [ready, setReady] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    manage({ action: "readDraft", eventId: event.id, revision: event.revision })
      .then(({ data }) => {
        if (active) {
          setPartners(Object.fromEntries((data.pairs ?? []).map((p) => [p.a, p.b])));
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [event.id, event.revision]);
  const pairs = event.roster.slice(0, half).map((p) => ({ a: p.id, b: partners[p.id] ?? "" }));
  const filled = pairs.filter((p) => p.b).length;
  const opens = Date.parse(event.start) - 48 * 3600000;
  const [now] = useState(() => Date.now());
  const canPublish = now >= opens;

  return (
    <div className="space-y-3">
      <Note>
        Draw partners offline, then record each Tier A player’s Tier B partner here. The draft stays private until you
        publish.
      </Note>
      {error && <Note tone="warn">{error}</Note>}
      <SectionTitle aside={<span className="text-xs text-muted-foreground">{filled} of {half} drawn</span>}>
        Pairs
      </SectionTitle>
      <Panel className="divide-y divide-border/60">
        {pairs.map(({ a, b }) => (
          <div key={a} className="grid grid-cols-[1fr_1.25rem_1fr] items-center gap-2 px-3 py-2">
            <span className="truncate text-sm font-semibold text-foreground">{playerName(event, a)}</span>
            <span className="text-center text-muted-foreground">&</span>
            <select
              disabled={!ready}
              className={cn(inputCls, "py-2", !b && "text-muted-foreground")}
              value={b}
              onChange={(e) => setPartners({ ...partners, [a]: e.target.value })}
            >
              <option value="">Tier B…</option>
              {event.roster.slice(half).map((p) => (
                <option key={p.id} value={p.id} disabled={b !== p.id && Object.values(partners).includes(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        ))}
      </Panel>
      {!canPublish && (
        <Note>
          Publishing opens{" "}
          {new Date(opens).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
          .
        </Note>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button className={btnCls} disabled={!ready} onClick={() => void save({ action: "draft", pairs }, "Draft saved")}>
          Save draft
        </button>
        <button
          className={btnPrimaryCls}
          disabled={!ready || filled < half || !canPublish}
          onClick={() => {
            if (confirm("Publish all pairs? Everyone will see them, and they can’t be changed.")) void save({ action: "publish", pairs }, "Pairs published");
          }}
        >
          Publish pairs
        </button>
      </div>
    </div>
  );
}

function PublishedPairs({ event }: { event: Event }) {
  return (
    <div className="space-y-3">
      <Note>
        <Check className="mr-1 inline h-3.5 w-3.5" /> Pairs are published.
      </Note>
      <Panel className="divide-y divide-border/60">
        {event.pairs.map((p, i) => (
          <div key={p.a} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="w-5 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
            <span className="font-medium text-foreground">{pairName(event, p.a)}</span>
          </div>
        ))}
      </Panel>
    </div>
  );
}

/* ---------- Steps 3–4: daily course and foursomes ---------- */

function Schedule({ event, day, save, cards }: { event: Event; day: Day; save: Save; cards: HoleCard[] }) {
  const { rows, error } = useDirectory("courses"),
    current = event.days[day];
  const [courseId, setCourse] = useState(current?.courseId ?? "");
  const [groups, setGroups] = useState<Group[]>(
    () =>
      current?.groups ??
      Array.from({ length: Math.ceil(event.pairs.length / 2) }, (_, i) => ({
        pairs: event.pairs.slice(i * 2, i * 2 + 2).map((p) => p.a),
        time: "",
      })),
  );
  const started = cards.some(
    (c) => c.day === day && [...Object.values(c.gross), ...Object.values(c.pins)].some((v) => v != null),
  );
  const fixed = started || !!current?.locked;

  function update(i: number, change: Partial<Group>) {
    setGroups(groups.map((g, n) => (n === i ? { ...g, ...change } : g)));
  }
  function swap(i: number, slot: number, id: string) {
    const original = groups[i].pairs[slot];
    setGroups(groups.map((g) => ({ ...g, pairs: g.pairs.map((p) => (p === id ? original : p === original ? id : p)) })));
  }

  return (
    <div className="space-y-3">
      {error && <Note tone="warn">{error}</Note>}
      {current?.locked ? (
        <Note>
          <Lock className="mr-1 inline h-3.5 w-3.5" /> Day {day} is locked. Reopen it to correct scores.
        </Note>
      ) : started ? (
        <Note>Scoring has started — the course and foursomes are fixed. You can still correct scores from each card.</Note>
      ) : null}

      <fieldset disabled={fixed} className="space-y-3">
        <Panel className="p-4">
          <Field label="Course and tees">
            <select className={inputCls} value={courseId} onChange={(e) => setCourse(e.target.value)}>
              <option value="">Select course…</option>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </Field>
          <Link to="/admin/courses" className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground underline">
            <MapPin className="h-3 w-3" /> Course library
          </Link>
        </Panel>

        <SectionTitle>Foursomes</SectionTitle>
        {groups.map((g, i) => (
          <Panel key={i}>
            <div className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-2.5">
              <span className="font-semibold text-foreground">Group {i + 1}</span>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  aria-label={"Group " + (i + 1) + " tee time"}
                  className={cn(inputCls, "w-32 py-1.5")}
                  value={g.time}
                  onChange={(e) => update(i, { time: e.target.value })}
                />
                {current && (
                  <Link
                    to={"/event/" + event.id + "/card/" + day + "/" + i}
                    className="rounded-lg p-1.5 text-muted-foreground"
                    aria-label={"Open group " + (i + 1) + " card"}
                  >
                    <ClipboardPen className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
            <div className="space-y-2 p-3">
              {g.pairs.map((id, slot) => (
                <select
                  key={slot}
                  aria-label={"Group " + (i + 1) + " pair " + (slot + 1)}
                  className={inputCls}
                  value={id}
                  onChange={(e) => swap(i, slot, e.target.value)}
                >
                  {event.pairs.map((p) => (
                    <option key={p.a} value={p.a}>
                      {pairName(event, p.a)}
                    </option>
                  ))}
                </select>
              ))}
            </div>
          </Panel>
        ))}
        {!fixed && (
          <>
            <p className="px-1 text-[0.7rem] text-muted-foreground">Choosing a pair swaps it with wherever it currently sits.</p>
            <button
              className={cn(btnPrimaryCls, "w-full")}
              disabled={!courseId}
              onClick={() => void save({ action: "schedule", day, courseId, groups }, "Day " + day + " schedule saved")}
            >
              Save Day {day} schedule
            </button>
          </>
        )}
      </fieldset>

      {current && (
        <button
          className={cn(btnCls, "w-full")}
          onClick={() => {
            const msg = current.locked
              ? "Reopen Day " + day + "? This clears official awards that depend on it."
              : "Lock Day " + day + "? Players won’t be able to edit their cards.";
            if (confirm(msg))
              void save({ action: "lock", day, locked: !current.locked }, "Day " + day + (current.locked ? " reopened" : " locked"));
          }}
        >
          {current.locked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          {current.locked ? "Reopen" : "Lock"} Day {day}
        </button>
      )}
    </div>
  );
}

/* ---------- Step 5: official awards ---------- */

function Award({
  category,
  event,
  eligible,
  save,
}: {
  category: string;
  event: Event;
  eligible: { id: string; detail: string }[];
  save: Save;
}) {
  const saved = event.awards[category] ?? [];
  const [selected, setSelected] = useState(saved);
  const dirty = selected.length !== saved.length || selected.some((s) => !saved.includes(s));
  const name = (id: string) => (category.startsWith("team") ? pairName(event, id) : playerName(event, id));
  return (
    <Panel>
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
        <span className="text-sm font-semibold text-foreground">{awardTitle(category)}</span>
        {saved.length > 0 && !dirty && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
            <Check className="h-3.5 w-3.5" /> Official
          </span>
        )}
      </div>
      {eligible.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">No complete results yet.</p>
      ) : (
        <div className="divide-y divide-border/50">
          {eligible.map(({ id, detail }, i) => (i < 6 || selected.includes(id)) && (
            <label key={id} className="flex items-center gap-3 px-4 py-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={selected.includes(id)}
                onChange={(e) => setSelected(e.target.checked ? [...selected, id] : selected.filter((s) => s !== id))}
              />
              <span className="w-4 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-sm text-foreground">{name(id)}</span>
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">{detail}</span>
            </label>
          ))}
        </div>
      )}
      {(dirty || eligible.length > 0) && (
        <div className="border-t border-border/60 p-3">
          <button
            className={cn(dirty ? btnPrimaryCls : btnCls, "w-full py-2")}
            disabled={!dirty}
            onClick={() => void save({ action: "award", category, winners: selected }, awardTitle(category) + " saved")}
          >
            {dirty ? (selected.length ? "Confirm " + selected.length + " winner" + (selected.length > 1 ? "s" : "") : "Clear winners") : "Saved"}
          </button>
        </div>
      )}
    </Panel>
  );
}

function Awards({ event, cards, save }: { event: Event; cards: HoleCard[]; save: Save }) {
  const unlocked = days.filter((d) => !event.days[d]?.locked);
  return (
    <div className="space-y-3">
      {unlocked.length > 0 && (
        <Note tone="warn">Lock {unlocked.map((d) => "Day " + d).join(" and ")} before confirming winners that depend on it.</Note>
      )}
      <p className="px-1 text-xs text-muted-foreground">Rows are in finishing order. Tick more than one to share a prize.</p>
      {Object.keys(titles).map((key) => (
        <Award
          key={key}
          category={key}
          event={event}
          eligible={standings(event, cards, key)
            .filter((r) => r.thru === (key.startsWith("team") ? 18 : 36))
            .map((r) => ({ id: r.id, detail: formatToPar(r.total - r.par) + " · " + r.total }))}
          save={save}
        />
      ))}
      {days.flatMap(
        (day) =>
          event.days[day]?.course.holes
            .filter((h) => h.par === 3)
            .map((h) => (
              <Award
                key={day + h.number}
                category={"pin-" + day + "-" + h.number}
                event={event}
                eligible={pinEntries(cards, day, h.number).map(([id, n]) => ({ id, detail: distance(n) }))}
                save={save}
              />
            )) ?? [],
      )}
    </div>
  );
}

/* ---------- Editor shell ---------- */

type Step = "field" | "draw" | "day1" | "day2" | "awards";

function steps(event?: Event) {
  const frozen = !!event?.frozen,
    paired = !!event?.pairs.length;
  return [
    { id: "field" as Step, label: "Field", available: true, done: frozen },
    { id: "draw" as Step, label: "Draw", available: frozen, done: paired },
    { id: "day1" as Step, label: "Day 1", available: paired, done: !!event?.days["1"]?.locked },
    { id: "day2" as Step, label: "Day 2", available: paired, done: !!event?.days["2"]?.locked },
    {
      id: "awards" as Step,
      label: "Awards",
      available: paired,
      done: !!event && Object.values(event.awards).some((w) => w.length),
    },
  ];
}

function Editor({ event, step, onCreate }: { event?: Event; step: Step; onCreate: (id: string) => void }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [newId] = useState(() => crypto.randomUUID());
  const { cards, error: cardError } = useCards(event?.id);
  const { showToast } = useToast();
  const save: Save = async (fields, done = "Saved") => {
    setBusy(true);
    setError("");
    try {
      await manage({ ...fields, eventId: event?.id ?? newId, revision: event?.revision ?? 0 });
      showToast({ variant: "success", message: done });
      if (!event) onCreate(newId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset disabled={busy} className={cn("transition-opacity", busy && "opacity-60")}>
      {(error || cardError) && (
        <div role="alert" className="mb-3">
          <Note tone="warn">{error || cardError}</Note>
        </div>
      )}
      {step === "field" && (event?.frozen ? <FrozenField event={event} /> : <Roster event={event} save={save} />)}
      {event && step === "draw" && (event.pairs.length ? <PublishedPairs event={event} /> : <Draw event={event} save={save} />)}
      {event && (step === "day1" || step === "day2") && (
        <Schedule key={step} day={step === "day1" ? "1" : "2"} event={event} cards={cards} save={save} />
      )}
      {event && step === "awards" && <Awards event={event} cards={cards} save={save} />}
    </fieldset>
  );
}

function StepNav({ event, step, setStep }: { event?: Event; step: Step; setStep: (s: Step) => void }) {
  return (
    <div className="-mx-4 mb-4 overflow-x-auto px-4">
      <ol className="flex min-w-max gap-1.5">
        {steps(event).map((s, i) => (
          <li key={s.id}>
            <button
              disabled={!s.available}
              onClick={() => setStep(s.id)}
              aria-current={step === s.id ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-40",
                step === s.id
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                  : "border-border bg-card text-foreground",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full text-[0.6rem]",
                  s.done ? "bg-emerald-600 text-white" : step === s.id ? "bg-white/20" : "bg-muted",
                )}
              >
                {s.done ? <Check className="h-3 w-3" /> : i + 1}
              </span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function stageLabel(e: Event) {
  if (!e.frozen) return "Field open";
  if (!e.pairs.length) return "Awaiting draw";
  return eventStatus(e);
}

export default function Admin() {
  const { eventId } = useParams(),
    { events, loading, error } = useEvents(),
    go = useNavigate();
  const [params, setParams] = useSearchParams();
  const event = events.find((e) => e.id === eventId);

  if (loading) return <PageLoading />;

  if (!eventId)
    return (
      <div className="px-4 py-5">
        <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
          <ChevronLeft className="h-4 w-4" /> App
        </Link>
        <h1 className="mt-1 font-display text-2xl font-bold text-[var(--brand-primary)]">Admin</h1>
        {error && <div className="mt-3"><Note tone="warn">{error}</Note></div>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          {[
            { to: "/admin/players", label: "Player directory", Icon: Users },
            { to: "/admin/courses", label: "Course library", Icon: MapPin },
          ].map(({ to, label, Icon }) => (
            <Link key={to} to={to} className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card p-4 text-sm font-semibold text-foreground shadow-sm">
              <Icon className="h-4 w-4 text-[var(--brand-secondary)]" /> {label}
            </Link>
          ))}
        </div>
        <SectionTitle>Events</SectionTitle>
        <div className="space-y-2">
          {events.length === 0 && <Empty title="No events yet">Create one to start building the field.</Empty>}
          {events.map((e) => (
            <Link key={e.id} to={"/admin/event/" + e.id} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-4 shadow-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-foreground">{e.name}</div>
                <div className="text-xs text-muted-foreground">
                  {new Date(e.start).toLocaleDateString(undefined, { dateStyle: "medium" })} · {e.roster.length} players
                </div>
              </div>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wider text-muted-foreground">
                {stageLabel(e)}
              </span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          ))}
          <Link to="/admin/event/new" className={cn(btnPrimaryCls, "w-full")}>
            <Plus className="h-4 w-4" /> Create event
          </Link>
        </div>
      </div>
    );

  if (eventId !== "new" && !event)
    return (
      <div className="px-4 py-6">
        <Empty title="Event unavailable">{error}</Empty>
      </div>
    );

  const all = steps(event);
  const fallback = (all.find((s) => s.available && !s.done) ?? all[all.length - 1]).id;
  const requested = all.find((s) => s.id === params.get("step") && s.available)?.id;
  const step = requested ?? fallback;

  return (
    <div className="px-4 py-5">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> Admin
      </Link>
      <div className="mb-3 mt-1 flex items-end justify-between gap-3">
        <h1 className="min-w-0 truncate font-display text-2xl font-bold text-[var(--brand-primary)]">{event?.name ?? "New event"}</h1>
        {event && (
          <Link to={"/event/" + event.id} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--brand-secondary)]">
            View <ExternalLink className="h-3 w-3" />
          </Link>
        )}
      </div>
      <StepNav event={event} step={step} setStep={(s) => setParams({ step: s }, { replace: true })} />
      <Editor
        key={(event?.id ?? "new") + ":" + event?.revision}
        event={event}
        step={step}
        onCreate={(id) => go("/admin/event/" + id)}
      />
    </div>
  );
}
