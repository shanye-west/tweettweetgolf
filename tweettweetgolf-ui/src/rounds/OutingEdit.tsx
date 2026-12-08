import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Lock, Plus, Trash2, X } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { getErrorMessage } from "../api/errors";
import { formatIndex } from "../api/members";
import { Empty, PageLoading, Panel, SectionTitle } from "../invitational/ui";
import { btnCls, btnPrimaryCls, inputCls } from "../invitational/helpers";
import type { CourseDoc, PlayerDoc } from "../types";
import {
  MAX_GROUP_SIZE,
  MAX_GROUPS,
  outingsApi,
  scoredGroups,
  todayIso,
  useCourses,
  useOuting,
  useOutingCards,
  usePlayers,
  type OutingWithId,
} from "./data";

interface DraftGroup {
  /** Present for groups that already exist on the server. */
  id?: string;
  /** Client-only key for React lists. */
  key: string;
  teeTime: string;
  playerIds: string[];
}

let keySeq = 0;
const newKey = () => "k" + ++keySeq;

/** Create a round (`/rounds/new`) or edit one (`/rounds/:id/edit`). */
export default function OutingEdit() {
  const { outingId } = useParams();
  const { player, loading: authLoading } = useAuth();
  const { outing, loading } = useOuting(outingId);
  const { cards } = useOutingCards(outingId);
  const players = usePlayers();
  const courses = useCourses();

  if (authLoading || (outingId && loading) || !players || !courses) return <PageLoading />;
  if (!player)
    return (
      <div className="px-4 py-6">
        <Empty title="Sign in to start a round">
          <Link to="/login" state={{ from: "/rounds/new" }} className="underline">Sign in</Link>
        </Empty>
      </div>
    );
  if (outingId && !outing)
    return (
      <div className="px-4 py-6">
        <Empty title="Round not found" />
      </div>
    );
  return (
    <Form
      key={outing?.id ?? "new"}
      outing={outing}
      locked={scoredGroups(cards)}
      me={player}
      players={players}
      courses={courses.filter((c) => c.holes?.length === 18 && (c.rating ?? 0) > 0 && (c.slope ?? 0) > 0)}
    />
  );
}

function Form({
  outing,
  locked,
  me,
  players,
  courses,
}: {
  outing: OutingWithId | undefined;
  locked: Set<string>;
  me: PlayerDoc;
  players: PlayerDoc[];
  courses: CourseDoc[];
}) {
  const navigate = useNavigate();
  const [name, setName] = useState(outing?.name ?? "");
  const [date, setDate] = useState(outing?.date ?? todayIso());
  const [courseId, setCourseId] = useState(outing?.courseId ?? "");
  const [groups, setGroups] = useState<DraftGroup[]>(
    outing
      ? outing.groups.map((g) => ({ id: g.id, key: newKey(), teeTime: g.teeTime, playerIds: [...g.playerIds] }))
      : [{ key: newKey(), teeTime: "", playerIds: [me.id] }],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const placed = new Set(groups.flatMap((g) => g.playerIds));
  const available = players.filter((p) => !placed.has(p.id));
  const courseLocked = !!outing && locked.size > 0;

  const update = (key: string, fn: (g: DraftGroup) => DraftGroup) =>
    setGroups((gs) => gs.map((g) => (g.key === key ? fn(g) : g)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!courseId) return setError("Pick a course.");
    const nonEmpty = groups.filter((g) => g.playerIds.length > 0);
    if (nonEmpty.length === 0) return setError("Add at least one player.");
    setBusy(true);
    try {
      const r = await outingsApi.saveOuting({
        ...(outing ? { outingId: outing.id, revision: outing.revision } : {}),
        name: name.trim() || undefined,
        date,
        courseId,
        groups: nonEmpty.map((g) => ({ ...(g.id ? { id: g.id } : {}), teeTime: g.teeTime, playerIds: g.playerIds })),
      });
      navigate("/rounds/" + r.outingId, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't save the round"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="px-4 py-4">
      <Link to={outing ? "/rounds/" + outing.id : "/"} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground">
        <ChevronLeft className="h-4 w-4" /> {outing ? outing.name : "Rounds"}
      </Link>
      <h1 className="mt-1 font-display text-2xl font-bold text-[var(--brand-primary)]">{outing ? "Edit round" : "New round"}</h1>

      <SectionTitle>Course and date</SectionTitle>
      <Panel className="space-y-3 p-4">
        <label className="block">
          <span className="mb-1 block text-xs font-semibold text-muted-foreground">Course & tees</span>
          <select className={inputCls} value={courseId} onChange={(e) => setCourseId(e.target.value)} disabled={courseLocked} required>
            <option value="">Choose…</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.tees ? " · " + c.tees : ""}
              </option>
            ))}
          </select>
          {courseLocked && <span className="mt-1 block text-xs text-muted-foreground">Locked — scores have been entered.</span>}
          {courses.length === 0 && (
            <span className="mt-1 block text-xs text-muted-foreground">No rated courses yet — an admin can add one under Admin → Courses.</span>
          )}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Date</span>
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-muted-foreground">Name (optional)</span>
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Saturday game" />
          </label>
        </div>
      </Panel>

      <SectionTitle aside={<span className="text-xs text-muted-foreground">Up to {MAX_GROUP_SIZE} per group</span>}>
        Tee times
      </SectionTitle>
      <div className="space-y-2">
        {groups.map((g, i) => {
          const isLocked = !!g.id && locked.has(g.id);
          return (
            <Panel key={g.key} className="p-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold">Group {i + 1}</span>
                <input
                  type="time"
                  className={inputCls + " ml-auto w-32"}
                  value={g.teeTime}
                  onChange={(e) => update(g.key, (x) => ({ ...x, teeTime: e.target.value }))}
                  aria-label={`Group ${i + 1} tee time`}
                />
                {!isLocked && groups.length > 1 && (
                  <button
                    type="button"
                    className="rounded-lg p-2 text-muted-foreground"
                    aria-label={`Remove group ${i + 1}`}
                    onClick={() => setGroups((gs) => gs.filter((x) => x.key !== g.key))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <ul className="mt-2 space-y-1">
                {g.playerIds.map((id) => {
                  const p = byId.get(id);
                  return (
                    <li key={id} className="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-1.5 text-sm">
                      <span>
                        {p?.displayName ?? id}
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{formatIndex(p?.handicapIndex)}</span>
                      </span>
                      {isLocked ? (
                        <Lock className="h-3.5 w-3.5 text-muted-foreground" aria-label="Has scores" />
                      ) : (
                        <button
                          type="button"
                          aria-label={`Remove ${p?.displayName ?? id}`}
                          onClick={() => update(g.key, (x) => ({ ...x, playerIds: x.playerIds.filter((y) => y !== id) }))}
                        >
                          <X className="h-4 w-4 text-muted-foreground" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {!isLocked && g.playerIds.length < MAX_GROUP_SIZE && available.length > 0 && (
                <select
                  className={inputCls + " mt-2"}
                  value=""
                  aria-label={`Add a player to group ${i + 1}`}
                  onChange={(e) => {
                    const id = e.target.value;
                    if (id) update(g.key, (x) => ({ ...x, playerIds: [...x.playerIds, id] }));
                  }}
                >
                  <option value="">+ Add player…</option>
                  {available.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.displayName ?? p.id}
                    </option>
                  ))}
                </select>
              )}
            </Panel>
          );
        })}
        {groups.length < MAX_GROUPS && (
          <button
            type="button"
            className={btnCls + " w-full"}
            onClick={() => setGroups((gs) => [...gs, { key: newKey(), teeTime: "", playerIds: [] }])}
          >
            <Plus className="h-4 w-4" /> Add another tee time
          </button>
        )}
      </div>

      <p className="mt-3 px-1 text-xs text-muted-foreground">
        Handicap indexes are locked in when a player is added to the round. Anyone in a group — and you, as organizer — can keep score for it.
      </p>
      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" className={btnPrimaryCls + " mt-4 w-full"} disabled={busy}>
        {busy ? "Saving…" : outing ? "Save changes" : "Start round"}
      </button>
    </form>
  );
}
