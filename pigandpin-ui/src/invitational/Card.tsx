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
  playerName,
  useCards,
  useEvents,
  type Day,
} from "./data";

import ScoreGrid from "./ScoreGrid";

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
  const [selectedPinHole, setPinHole] = useState(0),
    [netView, setNetView] = useState(false),
    [writeError, setError] = useState("");
  if (!event || !days.includes(day) || !schedule || !group)
    return (
      <p>
        {error || (loading ? "Loading scorecard…" : "Scorecard unavailable.")}
      </p>
    );
  const byHole = new Map(
    cards
      .filter((c) => c.day === day && c.group === groupIndex)
      .map((c) => [c.hole, c]),
  );
  const pinHoles = schedule.course.holes
    .filter((h) => h.par === 3)
    .map((h) => h.number)
    .sort((a, b) => a - b);
  const pinHole = pinHoles.includes(selectedPinHole)
    ? selectedPinHole
    : pinHoles[0];
  const pinCard = byHole.get(pinHole);
  const member =
    !!player && groupPlayers(group, event.pairs).includes(player.id);
  const editable = !schedule.locked && (member || !!player?.isAdmin);
  function save(
    hole: number,
    field: "pins" | "gross",
    id: string,
    value: number | null,
  ) {
    if (!event || !editable || !byHole.has(hole)) return;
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
    <article>
      <header className="inv">
        <Link to={"/event/" + event.id}>Back to standings</Link>
        <h1>
          Day {day} · Group {groupIndex + 1}
        </h1>
        <p>
          {schedule.course.name} · {schedule.course.tees}
          {group.time && " · " + group.time}
        </p>
        <div
          role="group"
          aria-label="Individual scores"
          className="inv-actions"
        >
          <button aria-pressed={!netView} onClick={() => setNetView(false)}>
            Gross
          </button>
          <button aria-pressed={netView} onClick={() => setNetView(true)}>
            Net
          </button>
        </div>
        <p role="status" className="mb-2 text-sm">
          {readError ||
            writeError ||
            (schedule.locked
              ? "Day locked"
              : pending
                ? "Scores queued for sync"
                : cached
                  ? "Showing cached scores"
                  : editable
                    ? netView
                      ? "Switch to Gross to enter a score"
                      : "Tap a cell to enter a gross score"
                    : "View-only scorecard")}
        </p>
      </header>
      <ScoreGrid
        event={event}
        schedule={schedule}
        group={group}
        cards={byHole}
        editable={editable}
        netView={netView}
        save={(hole, id, score) => save(hole, "gross", id, score)}
      />
      <div className="inv">
        {pinHoles.length > 0 && (
          <details>
            <summary>Closest to the pin</summary>
            <label>
              Par-3 hole
              <select
                value={pinHole}
                onChange={(e) => setPinHole(Number(e.target.value))}
              >
                {pinHoles.map((h) => (
                  <option key={h} value={h}>
                    Hole {h}
                  </option>
                ))}
              </select>
            </label>
            {pinCard?.players.map((id) => (
              <div key={id}>
                <h3>
                  {playerName(event, id)} ·{" "}
                  {pinCard.pins[id] != null
                    ? distance(pinCard.pins[id])
                    : "No distance"}
                </h3>
                {editable && (
                  <PinInput
                    key={event.id + ":" + cardId(day, groupIndex, pinHole)}
                    value={pinCard.pins[id] ?? null}
                    save={(v) => save(pinHole, "pins", id, v)}
                  />
                )}
              </div>
            ))}
          </details>
        )}
      </div>
    </article>
  );
}
