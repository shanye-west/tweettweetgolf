import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { doc, updateDoc, FieldPath } from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../contexts/AuthContext";
import {
  cardId,
  days,
  distance,
  groupPlayers,
  manage,
  pairName,
  playerName,
  strokes,
  useCards,
  useEvents,
  type Day,
} from "./data";

function GrossInput({
  value,
  save,
  name,
}: {
  value: number | null;
  save: (n: number | null) => void;
  name: string;
}) {
  const [draft, setDraft] = useState(value?.toString() ?? "");
  return (
    <form
      className="inv-actions inv-score"
      onSubmit={(e) => {
        e.preventDefault();
        save(draft === "" ? null : Number(draft));
      }}
    >
      <label>
        Gross
        <input
          aria-label={name + " gross"}
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <button disabled={draft === (value?.toString() ?? "")}>Save</button>
    </form>
  );
}
function PinInput({
  value,
  save,
}: {
  value: number | null;
  save: (n: number | null) => void;
}) {
  const [feet, setFeet] = useState(""),
    [inch, setInch] = useState("");
  return (
    <form
      className="inv-actions inv-score"
      onSubmit={(e) => {
        e.preventDefault();
        save(Number(feet) * 12 + Number(inch));
        setFeet("");
        setInch("");
      }}
    >
      <label>
        Feet
        <input
          type="number"
          min="0"
          step="1"
          value={feet}
          onChange={(e) => setFeet(e.target.value)}
        />
      </label>
      <label>
        Inches
        <input
          type="number"
          min="0"
          max="11"
          step="1"
          value={inch}
          onChange={(e) => setInch(e.target.value)}
        />
      </label>
      <button disabled={!feet && !inch}>Post distance</button>
      {value != null && (
        <button type="button" onClick={() => save(null)}>
          Clear distance
        </button>
      )}
    </form>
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
  const { cards, pending, cached, error: readError } = useCards(eventId);
  const { player } = useAuth();
  const [hole, setHole] = useState(1),
    [writeError, setError] = useState("");
  if (!event || !days.includes(day) || !schedule || !group)
    return (
      <p>
        {error || (loading ? "Loading scorecard…" : "Scorecard unavailable.")}
      </p>
    );
  const info = schedule.course.holes.find((h) => h.number === hole)!;
  const card = cards.find(
    (c) => c.day === day && c.group === groupIndex && c.hole === hole,
  );
  const member =
    !!player && groupPlayers(group, event.pairs).includes(player.id);
  const editable = !!card && !schedule.locked && (member || player?.isAdmin);
  function save(field: "pins" | "gross", id: string, value: number | null) {
    if (!event || !editable) return;
    setError("");
    const write = member
      ? updateDoc(
          doc(
            db,
            "invitationals",
            event.id,
            "cards",
            cardId(day, groupIndex, hole),
          ),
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
    void write.catch((e) => setError("Could not save. " + e.message));
  }
  return (
    <article className="inv">
      <Link to={"/event/" + event.id}>Back to standings</Link>
      <h1>
        Day {day} · Group {groupIndex + 1}
      </h1>
      <p>
        {schedule.course.name} · {schedule.course.tees}{" "}
        {group.time && " · " + group.time}
      </p>
      <div className="inv-line">
        <label>
          Hole
          <select
            value={hole}
            onChange={(e) => setHole(Number(e.target.value))}
          >
            {Array.from({ length: 18 }, (_, i) => (
              <option value={i + 1} key={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <strong>
          Par {info.par} · Stroke index {info.hcpIndex}
        </strong>
      </div>
      <p role="status">
        {readError ||
          writeError ||
          (schedule.locked
            ? "Day locked"
            : pending
              ? "Scores queued for sync"
              : cached
                ? "Showing cached scores"
                : editable
                  ? "Ready for score entry"
                  : "View-only scorecard")}
      </p>
      {group.pairs.map((a) => {
        const pair = event.pairs.find((p) => p.a === a)!;
        const results = [pair.a, pair.b].map((id) => {
          const entrant = event.roster.find((r) => r.id === id)!;
          const gross = card?.gross[id] ?? null;
          const allowance = strokes(
            entrant.index,
            schedule.course,
            info.hcpIndex,
          );
          return {
            id,
            gross,
            allowance,
            net: gross === null ? null : gross - allowance,
          };
        });
        const best = Math.min(...results.map((r) => r.net ?? Infinity));
        return (
          <section className="inv-panel" key={a}>
            <h2>{pairName(event, a)}</h2>
            {results.map((r) => (
              <div key={r.id} className="inv-line">
                <div>
                  <strong>{playerName(event, r.id)}</strong>
                  <br />
                  <small>{r.allowance} handicap strokes</small>
                  <p className={r.net === best ? "best" : ""}>
                    {r.net == null
                      ? "Awaiting score"
                      : "Net " + r.net + (r.net === best ? " · Best ball" : "")}
                  </p>
                </div>
                {editable ? (
                  <GrossInput
                    key={day + ":" + groupIndex + ":" + hole + ":" + r.gross}
                    name={playerName(event, r.id)}
                    value={r.gross}
                    save={(v) => save("gross", r.id, v)}
                  />
                ) : (
                  <span>Gross {r.gross ?? "—"}</span>
                )}
              </div>
            ))}
          </section>
        );
      })}
      {info.par === 3 && (
        <details>
          <summary>Closest to the pin</summary>
          {(card?.players ?? []).map((id) => (
            <div key={id}>
              <h3>
                {playerName(event, id)} ·{" "}
                {card?.pins[id] != null
                  ? distance(card.pins[id])
                  : "No distance"}
              </h3>
              {editable && (
                <PinInput
                  key={hole}
                  value={card?.pins[id] ?? null}
                  save={(v) => save("pins", id, v)}
                />
              )}
            </div>
          ))}
        </details>
      )}
      <div className="inv-line">
        <button disabled={hole === 1} onClick={() => setHole(hole - 1)}>
          Previous hole
        </button>
        <button
          className="primary"
          disabled={hole === 18}
          onClick={() => setHole(hole + 1)}
        >
          Next hole
        </button>
      </div>
    </article>
  );
}
