// Shared by the callable and the PWA. IDs of pairs are the Tier A player's ID.
export type Day = "1" | "2";
export const days: Day[] = ["1", "2"];
export interface Entrant {
  id: string;
  name: string;
  index: number;
}
export interface Pair {
  a: string;
  b: string;
}
export interface Group {
  pairs: string[];
  time: string;
}
export interface Course {
  name: string;
  tees: string;
  rating: number;
  slope: number;
  par: number;
  holes: { number: number; par: number; hcpIndex: number }[];
}
export interface Schedule {
  courseId: string;
  course: Course;
  groups: Group[];
  locked: boolean;
}
export interface Invitational {
  name: string;
  start: string;
  playerIds?: string[];
  roster: Entrant[];
  frozen: boolean;
  pairs: Pair[];
  days: Partial<Record<Day, Schedule>>;
  awards: Record<string, string[]>;
  revision: number;
}
export interface HoleCard {
  day: Day;
  group: number;
  hole: number;
  players: string[];
  par3: boolean;
  gross: Record<string, number | null>;
  pins: Record<string, number | null>;
}
export function cardId(day: Day, group: number, hole: number) {
  return day + "_" + group + "_" + hole;
}
export function groupPlayers(group: Group, pairs: Pair[]) {
  return group.pairs.flatMap((id) => {
    const pair = pairs.find((p) => p.a === id);
    return pair ? [pair.a, pair.b] : [];
  });
}
export function strokes(index: number, course: Course, rank: number) {
  const handicap = Math.round(
    (index * course.slope) / 113 + course.rating - course.par,
  );
  const magnitude = Math.abs(handicap);
  const priority = handicap < 0 ? 19 - rank : rank;
  return (
    Math.sign(handicap) *
    (Math.floor(magnitude / 18) + Number(priority <= magnitude % 18))
  );
}
export interface Standing {
  id: string;
  total: number;
  par: number;
  thru: number;
  provisional: boolean;
}
export function standings(
  event: Invitational,
  cards: HoleCard[],
  category: string,
): Standing[] {
  const teamDay =
    category === "team1" ? "1" : category === "team2" ? "2" : null;
  const rows = new Map<string, Standing>();
  for (const id of teamDay
    ? event.pairs.map((p) => p.a)
    : event.roster.map((p) => p.id)) {
    rows.set(id, { id, total: 0, par: 0, thru: 0, provisional: false });
  }
  function add(id: string, score: number, par: number, provisional = false) {
    const row = rows.get(id);
    if (!row) return;
    row.total += score;
    row.par += par;
    row.thru++;
    row.provisional ||= provisional;
  }
  for (const card of cards) {
    if (teamDay && card.day !== teamDay) continue;
    const schedule = event.days[card.day];
    const hole = schedule?.course.holes.find((h) => h.number === card.hole);
    if (!schedule || !hole) continue;
    const net = new Map<string, number>();
    for (const id of card.players) {
      const player = event.roster.find((p) => p.id === id);
      const gross = card.gross[id];
      if (!player || gross == null) continue;
      const score =
        gross - strokes(player.index, schedule.course, hole.hcpIndex);
      net.set(id, score);
      if (!teamDay) add(id, category === "gross" ? gross : score, hole.par);
    }
    if (teamDay)
      for (const pair of event.pairs) {
        const scores = [net.get(pair.a), net.get(pair.b)].filter(
          (v): v is number => v !== undefined,
        );
        if (scores.length)
          add(pair.a, Math.min(...scores), hole.par, scores.length < 2);
      }
  }
  return [...rows.values()].sort(
    (a, b) =>
      Number(!a.thru) - Number(!b.thru) ||
      a.total - a.par - (b.total - b.par) ||
      b.thru - a.thru,
  );
}
export function pinEntries(cards: HoleCard[], day: Day, hole: number) {
  return cards
    .filter((c) => c.day === day && c.hole === hole && c.par3)
    .flatMap((c) => Object.entries(c.pins))
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .sort((a, b) => a[1] - b[1]);
}
