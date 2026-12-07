import { useEffect, useState } from "react";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { db, functions } from "../firebase";
import type {
  Invitational,
  HoleCard,
} from "../../../functions/src/invitational/model";
export * from "../../../functions/src/invitational/model";
export type Event = Invitational & { id: string };
export const manage = httpsCallable<
  Record<string, unknown>,
  { revision?: number; pairs?: { a: string; b: string }[] }
>(functions, "manageInvitational");

export function useEvents() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(
    () =>
      onSnapshot(
        query(collection(db, "invitationals"), orderBy("start", "desc")),
        (snap) => {
          setEvents(
            snap.docs.map((d) => ({ ...(d.data() as Invitational), id: d.id })),
          );
          setLoading(false);
        },
        (e) => {
          setError(e.message);
          setLoading(false);
        },
      ),
    [],
  );
  return { events, loading, error };
}
export function useCards(id: string | undefined) {
  const [state, setState] = useState<{
    id?: string;
    cards: HoleCard[];
    pending: boolean;
    cached: boolean;
    error: string;
  }>({ cards: [], pending: false, cached: false, error: "" });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      collection(db, "invitationals", id, "cards"),
      { includeMetadataChanges: true },
      (s) => {
        setState({
          id,
          cards: s.docs.map((d) => d.data() as HoleCard),
          pending: s.metadata.hasPendingWrites,
          cached: s.metadata.fromCache,
          error: "",
        });
      },
      (e) =>
        setState({
          id,
          cards: [],
          pending: false,
          cached: false,
          error: e.message,
        }),
    );
  }, [id]);
  return state.id === id
    ? state
    : { cards: [], pending: false, cached: false, error: "" };
}
export function playerName(e: Invitational, id: string) {
  return e.roster.find((p) => p.id === id)?.name ?? id;
}
export function pairName(e: Invitational, id: string) {
  const pair = e.pairs.find((p) => p.a === id);
  return pair ? [pair.a, pair.b].map((p) => playerName(e, p)).join(" / ") : id;
}
export function distance(inches: number) {
  return Math.floor(inches / 12) + "′ " + (inches % 12) + "″";
}
export const titles: Record<string, string> = {
  net: "Individual net",
  gross: "Individual gross",
  team1: "Day 1 team net",
  team2: "Day 2 team net",
};
export function awardTitle(key: string) {
  const [, day, hole] = key.split("-");
  return (
    titles[key] ?? "Day " + day + " · Hole " + hole + " closest to the pin"
  );
}
