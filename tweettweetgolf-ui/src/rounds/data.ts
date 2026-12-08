import { useEffect, useState } from "react";
import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import type { Outing, OutingCard } from "../../../functions/src/outings/model";
import type { CourseDoc, PlayerDoc } from "../types";
export * from "../../../functions/src/outings/model";

export type OutingWithId = Outing & { id: string };

function call<Req, Res>(name: string) {
  return async (data: Req): Promise<Res> => (await httpsCallable<Req, Res>(functions, name)(data)).data;
}

export interface SaveOutingRequest {
  outingId?: string;
  revision?: number;
  name?: string;
  date: string;
  courseId: string;
  groups: { id?: string; teeTime: string; playerIds: string[] }[];
}

export const outingsApi = {
  saveOuting: call<SaveOutingRequest, { success: boolean; outingId: string; revision: number }>("saveOuting"),
  setOutingStatus: call<{ outingId: string; revision: number; status: "live" | "final" }, { revision: number }>(
    "setOutingStatus",
  ),
  deleteOuting: call<{ outingId: string }, { success: boolean }>("deleteOuting"),
  overrideOutingScore: call<
    { outingId: string; groupId: string; hole: number; playerId: string; value: number | null },
    { success: boolean }
  >("overrideOutingScore"),
};

/**
 * The group's most recent rounds, newest first. Every page uses the same
 * default query, so the SDK shares one listener. A friends group is small, so
 * per-player views filter this client-side instead of needing an index.
 */
export function useOutings(max = 100) {
  const [state, setState] = useState<{ outings: OutingWithId[]; loading: boolean; error: string }>({
    outings: [],
    loading: true,
    error: "",
  });
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "outings"), orderBy("date", "desc"), limit(max)),
        (snap) =>
          setState({
            outings: snap.docs.map((d) => ({ ...(d.data() as Outing), id: d.id })),
            loading: false,
            error: "",
          }),
        (e) => setState({ outings: [], loading: false, error: e.message }),
      ),
    [max],
  );
  return state;
}

export function useOuting(id: string | undefined) {
  const [state, setState] = useState<{ id?: string; outing?: OutingWithId; loading: boolean; error: string }>({
    loading: true,
    error: "",
  });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(db, "outings", id),
      (snap) =>
        setState({
          id,
          outing: snap.exists() ? { ...(snap.data() as Outing), id: snap.id } : undefined,
          loading: false,
          error: "",
        }),
      (e) => setState({ id, loading: false, error: e.message }),
    );
  }, [id]);
  return state.id === id ? state : { outing: undefined, loading: !!id, error: "" };
}

/** Every card in a round, plus whether this device still has unsynced writes. */
export function useOutingCards(id: string | undefined) {
  const [state, setState] = useState<{ id?: string; cards: OutingCard[]; pending: boolean; error: string }>({
    cards: [],
    pending: false,
    error: "",
  });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      collection(db, "outings", id, "cards"),
      { includeMetadataChanges: true },
      (s) =>
        setState({
          id,
          cards: s.docs.map((d) => d.data() as OutingCard),
          pending: s.metadata.hasPendingWrites,
          error: "",
        }),
      (e) => setState({ id, cards: [], pending: false, error: e.message }),
    );
  }, [id]);
  return state.id === id ? state : { cards: [], pending: false, error: "" };
}

/** Live list of a whole collection, sorted by a label. Used for players and courses pickers. */
function useCollection<T extends { id: string }>(name: string, label: (t: T) => string) {
  const [items, setItems] = useState<T[] | null>(null);
  useEffect(
    () =>
      onSnapshot(collection(db, name), (snap) =>
        setItems(
          snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T).sort((a, b) => label(a).localeCompare(label(b))),
        ),
      ),
    // label is a stable module-level function at every call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [name],
  );
  return items;
}

const playerLabel = (p: PlayerDoc) => p.displayName ?? p.id;
const courseLabel = (c: CourseDoc) => `${c.name} ${c.tees ?? ""}`;
export const usePlayers = () => useCollection<PlayerDoc>("players", playerLabel);
export const useCourses = () => useCollection<CourseDoc>("courses", courseLabel);

/** Today's local date as YYYY-MM-DD. */
export function todayIso(now = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function formatDate(iso: string) {
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

export function formatTeeTime(t: string) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function playerName(outing: Outing, id: string) {
  return outing.players.find((p) => p.id === id)?.name ?? id;
}
