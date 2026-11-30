import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../firebase";
import {
  awardTitle,
  days,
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

type Directory = { id: string; label: string }[];
type Save = (fields: Record<string, unknown>) => Promise<void>;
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
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
function Roster({ event, save }: { event?: Event; save: Save }) {
  const { rows, error } = useDirectory("players");
  const [name, setName] = useState(
      event?.name ?? "Pig & Pin Golf Invitational",
    ),
    [start, setStart] = useState(event ? localTime(event.start) : "");
  const [roster, setRoster] = useState<Entrant[]>(event?.roster ?? []),
    [next, setNext] = useState(""),
    [index, setIndex] = useState("");
  const [freeze, setFreeze] = useState(false);
  const sorted = [...roster].sort((a, b) => a.index - b.index);
  function move(id: string) {
    const i = sorted.findIndex((p) => p.id === id);
    [sorted[i - 1], sorted[i]] = [sorted[i], sorted[i - 1]];
    setRoster(sorted);
  }
  return (
    <section>
      <h2>Event and field</h2>
      {error && <p role="alert">{error}</p>}
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Tournament start · your local time
        <input
          type="datetime-local"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <form
        className="inv-actions"
        onSubmit={(e) => {
          e.preventDefault();
          const row = rows.find((r) => r.id === next);
          if (row) {
            setRoster([
              ...sorted,
              { id: next, name: row.label, index: Number(index) },
            ]);
            setNext("");
            setIndex("");
          }
        }}
      >
        <label>
          Player
          <select
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
          >
            <option value="">Select player</option>
            {rows
              .filter((r) => !roster.some((p) => p.id === r.id))
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
          </select>
        </label>
        <label>
          Handicap index
          <small>For a plus handicap, enter a negative number (e.g. −2.0).</small>
          <input
            required
            type="number"
            step="0.1"
            value={index}
            onChange={(e) => setIndex(e.target.value)}
          />
        </label>
        <button>Add to field</button>
      </form>
      {sorted.map((p, i) => (
        <div className="inv-line" key={p.id}>
          <span>
            {p.name} · {p.index}{" "}
            {sorted.length % 2 === 0 &&
              (i < sorted.length / 2 ? " · A" : " · B")}
          </span>
          <div>
            {i > 0 && sorted[i - 1].index === p.index && (
              <button onClick={() => move(p.id)}>Move up</button>
            )}{" "}
            <button
              onClick={() => setRoster(roster.filter((r) => r.id !== p.id))}
            >
              Remove
            </button>
          </div>
        </div>
      ))}
      <label>
        <span>
          <input
            type="checkbox"
            checked={freeze}
            onChange={(e) => setFreeze(e.target.checked)}
          />{" "}
          Freeze handicap indexes and tiers for the draw
        </span>
      </label>
      <button
        className="primary"
        disabled={!name.trim() || !start}
        onClick={() =>
          void save({
            action: "roster",
            name,
            start: new Date(start).toISOString(),
            roster: sorted,
            freeze,
          })
        }
      >
        {freeze ? "Freeze field" : "Save field"}
      </button>
    </section>
  );
}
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
          setPartners(
            Object.fromEntries((data.pairs ?? []).map((p) => [p.a, p.b])),
          );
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
  const pairs = event.roster
    .slice(0, half)
    .map((p) => ({ a: p.id, b: partners[p.id] ?? "" }));
  return (
    <section>
      <h2>Offline partner draw</h2>
      <p>
        Record each Tier A player’s drawn partner. The draft is private until
        publication.
      </p>
      {error && <p>{error}</p>}
      {pairs.map(({ a, b }) => (
        <label key={a}>
          {playerName(event, a)}
          <select
            disabled={!ready}
            value={b}
            onChange={(e) => setPartners({ ...partners, [a]: e.target.value })}
          >
            <option value="">Choose Tier B partner</option>
            {event.roster.slice(half).map((p) => (
              <option
                key={p.id}
                value={p.id}
                disabled={
                  !!p.id && b !== p.id && Object.values(partners).includes(p.id)
                }
              >
                {p.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <div className="inv-actions">
        <button
          disabled={!ready}
          onClick={() => void save({ action: "draft", pairs })}
        >
          Save private draft
        </button>
        <button
          className="primary"
          disabled={!ready || pairs.some((p) => !p.b)}
          onClick={() => void save({ action: "publish", pairs })}
        >
          Publish pairs
        </button>
      </div>
    </section>
  );
}
function Schedule({
  event,
  day,
  save,
  cards,
}: {
  event: Event;
  day: Day;
  save: Save;
  cards: HoleCard[];
}) {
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
    (c) =>
      c.day === day &&
      [...Object.values(c.gross), ...Object.values(c.pins)].some(
        (v) => v != null,
      ),
  );
  function update(i: number, change: Partial<Group>) {
    setGroups(groups.map((g, n) => (n === i ? { ...g, ...change } : g)));
  }
  function swap(i: number, slot: number, id: string) {
    const original = groups[i].pairs[slot];
    setGroups(
      groups.map((g) => ({
        ...g,
        pairs: g.pairs.map((p) =>
          p === id ? original : p === original ? id : p,
        ),
      })),
    );
  }
  return (
    <details>
      <summary>Day {day} course and foursomes</summary>
      {error && <p>{error}</p>}
      <fieldset disabled={started || current?.locked}>
        <label>
          Rated course and tees
          <select value={courseId} onChange={(e) => setCourse(e.target.value)}>
            <option value="">Select course</option>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        {groups.map((g, i) => (
          <div key={i}>
            <h3>Group {i + 1}</h3>
            {g.pairs.map((id, slot) => (
              <label key={slot}>
                Pair {slot + 1}
                <select
                  value={id}
                  onChange={(e) => swap(i, slot, e.target.value)}
                >
                  {event.pairs.map((p) => (
                    <option key={p.a} value={p.a}>
                      {pairName(event, p.a)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Tee time
              <input
                type="time"
                value={g.time}
                onChange={(e) => update(i, { time: e.target.value })}
              />
            </label>
          </div>
        ))}
        <button
          disabled={!courseId}
          onClick={() =>
            void save({ action: "schedule", day, courseId, groups })
          }
        >
          Save Day {day} schedule
        </button>
      </fieldset>
      {current && (
        <p className="inv-actions">
          <button
            onClick={() => {
              if (
                !current.locked ||
                window.confirm(
                  "Reopening clears official awards that use this day. Continue?",
                )
              )
                void save({ action: "lock", day, locked: !current.locked });
            }}
          >
            {current.locked ? "Reopen" : "Lock"} Day {day}
          </button>
        </p>
      )}
    </details>
  );
}
function Award({
  category,
  event,
  eligible,
  save,
}: {
  category: string;
  event: Event;
  eligible: string[];
  save: Save;
}) {
  const [selected, setSelected] = useState(event.awards[category] ?? []);
  return (
    <details>
      <summary>{awardTitle(category)}</summary>
      {eligible.length === 0 ? (
        <p>No eligible results yet.</p>
      ) : (
        eligible.map((id) => (
          <label key={id}>
            <span>
              <input
                type="checkbox"
                checked={selected.includes(id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, id]
                      : selected.filter((s) => s !== id),
                  )
                }
              />{" "}
              {category.startsWith("team")
                ? pairName(event, id)
                : playerName(event, id)}
            </span>
          </label>
        ))
      )}
      <button
        onClick={() =>
          void save({ action: "award", category, winners: selected })
        }
      >
        Save official winners
      </button>
    </details>
  );
}
function Editor({
  event,
  onCreate,
}: {
  event?: Event;
  onCreate: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [newId] = useState(() => crypto.randomUUID());
  const { cards, error: cardError } = useCards(event?.id);
  const save: Save = async (fields) => {
    setBusy(true);
    setError("");
    try {
      await manage({
        ...fields,
        eventId: event?.id ?? newId,
        revision: event?.revision ?? 0,
      });
      if (!event) onCreate(newId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset disabled={busy}>
      {(error || cardError) && (
        <p role="alert" className="error">
          {error || cardError}
        </p>
      )}
      {(!event || !event.frozen) && <Roster event={event} save={save} />}
      {event?.frozen &&
        (event.pairs.length === 0 ? (
          <Draw event={event} save={save} />
        ) : (
          <>
            <h2>Daily scoring groups</h2>
            {days.map((day) => (
              <Schedule
                key={day}
                day={day}
                event={event}
                cards={cards}
                save={save}
              />
            ))}
            <h2>Official awards</h2>
            <p>
              Lock the relevant days before confirming winners. Select multiple
              winners for a shared prize.
            </p>
            {Object.keys(titles).map((key) => (
              <Award
                key={key}
                category={key}
                event={event}
                eligible={standings(event, cards, key)
                  .filter((r) => r.thru === (key.startsWith("team") ? 18 : 36))
                  .map((r) => r.id)}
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
                      eligible={pinEntries(cards, day, h.number).map(
                        ([id]) => id,
                      )}
                      save={save}
                    />
                  )) ?? [],
            )}
          </>
        ))}
    </fieldset>
  );
}
export default function Admin() {
  const { eventId } = useParams(),
    { events, loading, error } = useEvents(),
    go = useNavigate();
  const event = events.find((e) => e.id === eventId);
  return (
    <article className="inv">
      <h1>{event?.name ?? "Invitational admin"}</h1>
      <div className="inv-actions">
        <Link to="/admin/players">Player directory</Link>
        <Link to="/admin/courses">Course library</Link>
        {event && (
          <Link to={"/event/" + event.id}>View event and scorecards</Link>
        )}
      </div>
      {error ? (
        <p>{error}</p>
      ) : loading ? (
        <p>Loading…</p>
      ) : !eventId ? (
        <>
          <h2>Events</h2>
          {events.map((e) => (
            <Link className="inv-line" key={e.id} to={"/admin/event/" + e.id}>
              {e.name}
            </Link>
          ))}
          <Link className="inv-link" to="/admin/event/new">
            Create event
          </Link>
        </>
      ) : eventId === "new" || event ? (
        <Editor
          key={(event?.id ?? "new") + ":" + event?.revision}
          event={event}
          onCreate={(id) => go("/admin/event/" + id)}
        />
      ) : (
        <p>Event unavailable.</p>
      )}
    </article>
  );
}
