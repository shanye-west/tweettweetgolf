import { useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import {
  awardTitle,
  days,
  distance,
  groupPlayers,
  pairName,
  pinEntries,
  playerName,
  standings,
  titles,
  useCards,
  useEvents,
  type Event,
  type HoleCard,
} from "./data";

function Boards({ event, cards }: { event: Event; cards: HoleCard[] }) {
  const [tab, setTab] = useState("net");
  const rows = standings(event, cards, tab);
  return (
    <section>
      <h2>Live standings</h2>
      <div className="inv-tabs">
        {Object.entries({ ...titles, pins: "Closest to the pin" }).map(
          ([id, label]) => (
            <button
              key={id}
              aria-pressed={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      {tab === "pins" ? (
        days.map((day) => (
          <div key={day}>
            <h3>Day {day}</h3>
            {!event.days[day] && <p>Course pending.</p>}
            {event.days[day]?.course.holes
              .filter((h) => h.par === 3)
              .map((h) => {
                const entries = pinEntries(cards, day, h.number);
                return (
                  <div key={h.number} className="inv-line">
                    <strong>Hole {h.number}</strong>
                    <span>
                      {entries.length
                        ? entries
                            .filter((x) => x[1] === entries[0][1])
                            .map(
                              ([id, n]) =>
                                playerName(event, id) + " · " + distance(n),
                            )
                            .join(", ")
                        : "Open"}
                    </span>
                  </div>
                );
              })}
          </div>
        ))
      ) : (
        <div className="inv-panel">
          <table>
            <thead>
              <tr>
                <th>{tab.startsWith("team") ? "Pair" : "Player"}</th>
                <th>To par</th>
                <th>Strokes</th>
                <th>Thru</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    {tab.startsWith("team") ? (
                      pairName(event, r.id)
                    ) : (
                      <Link to={"/event/" + event.id + "/player/" + r.id}>
                        {playerName(event, r.id)}
                      </Link>
                    )}
                  </td>
                  <td>
                    {r.thru
                      ? r.total - r.par === 0
                        ? "E"
                        : (r.total > r.par ? "+" : "") + (r.total - r.par)
                      : "—"}
                  </td>
                  <td>{r.thru ? r.total : "—"}</td>
                  <td>
                    {r.thru}
                    {r.provisional ? "*" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.some((r) => r.provisional) && (
            <small>* One or more holes have only one partner’s score.</small>
          )}
        </div>
      )}
    </section>
  );
}
export default function Field() {
  const { eventId, playerId } = useParams();
  const { events, loading, error } = useEvents();
  const event = eventId ? events.find((e) => e.id === eventId) : events[0];
  const { cards, error: cardError } = useCards(event?.id);
  const { player } = useAuth();
  const go = useNavigate();
  if (!event)
    return (
      <article className="inv">
        <div className="inv-intro">
          <img src="/images/pigandpin-logo.svg" alt="" />
          <h1>
            Pig &amp; Pin
            <br />
            Golf Invitational
          </h1>
          <p>Two days of two-man best ball</p>
        </div>
        <h2>Tournament field</h2>
        <p>
          {error ||
            (loading
              ? "Loading the field…"
              : eventId
                ? "Event unavailable."
                : "The tournament roster hasn’t been posted yet.")}
        </p>
        {player?.isAdmin && <Link to="/admin">Set up an Invitational</Link>}
        {!eventId && !loading && !error && (
          <>
            <h2>Prizes</h2>
            <div className="inv-panel">
              <div className="inv-line">
                <strong>Individual</strong>
                <span>36-hole low gross and low net</span>
              </div>
              <div className="inv-line">
                <strong>Pairs</strong>
                <span>Best team net each day</span>
              </div>
              <div className="inv-line">
                <strong>Par 3s</strong>
                <span>Closest to the pin</span>
              </div>
            </div>
          </>
        )}
      </article>
    );
  if (playerId) {
    const entrant = event.roster.find((p) => p.id === playerId);
    return (
      <article className="inv">
        <Link to={"/event/" + event.id}>Back to field</Link>
        <h1>{entrant?.name ?? "Player unavailable"}</h1>
        {entrant && (
          <>
            <p>Handicap index {entrant.index}</p>
            {days.map((day) => (
              <section key={day}>
                <h2>Day {day}</h2>
                <table>
                  <thead>
                    <tr>
                      <th>Hole</th>
                      <th>Par</th>
                      <th>Gross</th>
                    </tr>
                  </thead>
                  <tbody>
                    {event.days[day]?.course.holes.map((h) => (
                      <tr key={h.number}>
                        <td>{h.number}</td>
                        <td>{h.par}</td>
                        <td>
                          {cards.find(
                            (c) =>
                              c.day === day &&
                              c.hole === h.number &&
                              c.players.includes(playerId),
                          )?.gross[playerId] ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            ))}
          </>
        )}
      </article>
    );
  }
  const link = (day: string, g: number) =>
    "/event/" + event.id + "/card/" + day + "/" + g;
  const myGroups = days.flatMap((day) =>
    (event.days[day]?.groups ?? []).flatMap((g, i) =>
      player && groupPlayers(g, event.pairs).includes(player.id)
        ? [{ day, i }]
        : [],
    ),
  );
  const awards = Object.entries(event.awards).filter(([, ids]) => ids.length);
  return (
    <article className="inv">
      {events.length > 1 && (
        <label>
          Invitational
          <select
            value={event.id}
            onChange={(e) => go("/event/" + e.target.value)}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <h1>{event.name}</h1>
      <p>
        {new Date(event.start).toLocaleDateString(undefined, {
          dateStyle: "long",
        })}{" "}
        · {event.roster.length} players · Two-day best ball
      </p>
      {cardError && <p role="alert">{cardError}</p>}
      {awards.length > 0 && (
        <section className="inv-panel">
          <h2>Official winners</h2>
          {awards.map(([key, ids]) => (
            <div className="inv-line" key={key}>
              <strong>{awardTitle(key)}</strong>
              {ids
                .map((id) =>
                  key.startsWith("team")
                    ? pairName(event, id)
                    : playerName(event, id),
                )
                .join(", ")}
            </div>
          ))}
        </section>
      )}
      {myGroups.length > 0 && (
        <div className="inv-actions">
          {myGroups.map(({ day, i }) => (
            <Link className="inv-link primary" key={day} to={link(day, i)}>
              My Day {day} card
            </Link>
          ))}
        </div>
      )}
      {Object.keys(event.days).length > 0 && (
        <Boards event={event} cards={cards} />
      )}
      {event.pairs.length > 0 ? (
        <>
          <h2>Partners</h2>
          <div className="inv-panel">
            {event.pairs.map((p, i) => (
              <div className="inv-line" key={p.a}>
                <small>Pair {i + 1}</small>
                {pairName(event, p.a)}
              </div>
            ))}
          </div>
          {days.map((day) => (
            <section key={day}>
              <h2>Day {day} foursomes</h2>
              {!event.days[day] ? (
                <p>Group assignments pending.</p>
              ) : (
                <>
                  <p>
                    {event.days[day].course.name} ·{" "}
                    {event.days[day].course.tees}
                  </p>
                  {event.days[day].groups.map((g, i) => (
                    <Link className="inv-line" key={i} to={link(day, i)}>
                      <strong>
                        Group {i + 1} {g.time}
                      </strong>
                      <span>
                        {g.pairs.map((p) => pairName(event, p)).join(" · ")}
                      </span>
                    </Link>
                  ))}
                </>
              )}
            </section>
          ))}
        </>
      ) : (
        <>
          <h2>Partner draw</h2>
          <p>
            {new Date(Date.parse(event.start) - 48 * 3600000).toLocaleString(
              undefined,
              { dateStyle: "medium", timeStyle: "short" },
            )}{" "}
            · Drawn offline
          </p>
        </>
      )}
      <details open={!event.pairs.length}>
        <summary>Individual field</summary>
        {event.roster.map((p, i) => (
          <div className="inv-line" key={p.id}>
            <Link to={"/event/" + event.id + "/player/" + p.id}>{p.name}</Link>
            <span>
              {event.frozen
                ? i < event.roster.length / 2
                  ? "Tier A · "
                  : "Tier B · "
                : ""}
              Index {p.index}
            </span>
          </div>
        ))}
      </details>
    </article>
  );
}
