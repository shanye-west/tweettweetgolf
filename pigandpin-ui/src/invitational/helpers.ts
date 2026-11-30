import { useParams } from "react-router-dom";
import { days, useEvents, type Day, type Event } from "./data";

/** The event a page is about: `/event/:eventId/...` or, by default, the newest. */
export function useCurrentEvent() {
  const { eventId } = useParams();
  const { events, loading, error } = useEvents();
  const event = eventId ? events.find((e) => e.id === eventId) : events[0];
  return { event, events, loading, error, eventId };
}

/** Path prefix that keeps a tab inside the event it was opened from. */
export function eventBase(eventId: string | undefined) {
  return eventId ? "/event/" + eventId : "";
}

/** The day being played (or most recently played) — the one people care about. */
export function currentDay(event: Event): Day {
  const open = days.find((d) => event.days[d] && !event.days[d]!.locked);
  if (open) return open;
  const scheduled = days.filter((d) => event.days[d]);
  return scheduled[scheduled.length - 1] ?? "1";
}

export function eventStatus(event: Event): "Upcoming" | "Live" | "Final" {
  if (Date.now() < Date.parse(event.start)) return "Upcoming";
  if (days.every((d) => event.days[d]?.locked)) return "Final";
  return "Live";
}

export function formatToPar(diff: number) {
  return diff === 0 ? "E" : (diff > 0 ? "+" : "") + diff;
}

export function toParClass(diff: number) {
  return diff < 0 ? "text-red-600" : diff === 0 ? "text-emerald-700" : "text-foreground";
}

/** Golf positions: equal scores share a place ("T3"), unscored rows get none. */
export function positions(scores: (number | null)[]) {
  return scores.map((s, i) => {
    if (s === null) return "";
    const place = scores.findIndex((x) => x === s) + 1;
    const tied = scores.some((x, j) => j !== i && x === s);
    return (tied ? "T" : "") + place;
  });
}
