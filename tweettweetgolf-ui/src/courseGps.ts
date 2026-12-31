/**
 * Course GPS: a native full-screen hole map with live yardages, in the iPhone
 * app only (iOS 18+). The screen and the course maps live in ios/App/App
 * (CourseGPS/, CourseMaps/). Location never reaches this web code.
 *
 * The same screen tracks shots (ShotTracker/). They're saved on the phone; this
 * code only tells it which round is being played and the player's scores.
 */
import { useEffect, useState } from "react";
import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./native";

/** Whose shots, in which round. */
export interface ShotRound {
  roundId: string;
  playerId: string;
}

interface OpenOptions extends Partial<ShotRound> {
  /** Open the shot editor instead of the map. */
  shots?: boolean;
  /** False when looking back at an earlier round, so Siri doesn't add to it. */
  playing?: boolean;
  scores?: Record<string, number>;
}

interface CourseGPSPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  open(options: { courseId: string } & OpenOptions): Promise<void>;
  syncRound(options: { courseId: string; scores: Record<string, number> } & ShotRound): Promise<void>;
}
const CourseGPS = registerPlugin<CourseGPSPlugin>("CourseGPS");

/** Courses with a bundled map. `match` recognises the course by its name in the app. */
export const GPS_COURSES = [
  { id: "torrey-pines-north", name: "Torrey Pines North", match: /torrey pines(?!.*\bsouth\b).*\bnorth\b/i },
  { id: "torrey-pines-south", name: "Torrey Pines South", match: /torrey pines(?!.*\bnorth\b).*\bsouth\b/i },
] as const;

export type GpsCourseId = (typeof GPS_COURSES)[number]["id"];

/** The bundled map for a course name, or null when there isn't one. */
export function gpsCourseId(courseName: string): GpsCourseId | null {
  return GPS_COURSES.find((c) => c.match.test(courseName))?.id ?? null;
}

/** True once we know this phone can show the GPS screen. Always false on the web. */
export function useCourseGpsAvailable(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!isNativeApp()) return;
    let active = true;
    CourseGPS.isAvailable().then(
      (r) => active && setAvailable(r.available),
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, []);
  return available;
}

/** Opens the GPS screen, or with `shots` the shot editor. */
export async function openCourseGps(courseId: GpsCourseId, options: OpenOptions = {}): Promise<void> {
  try {
    await CourseGPS.open({ courseId, ...options });
  } catch (e) {
    console.error("Course GPS didn't open", e);
  }
}

/**
 * Keeps the phone's shot tracker on the round being played, with the player's
 * scores by hole. Pass null when there's nothing to track.
 */
export function useShotRound(courseId: GpsCourseId | null, round: ShotRound | null, scores: Record<string, number>): void {
  const roundId = round?.roundId;
  const playerId = round?.playerId;
  const json = JSON.stringify(scores);
  useEffect(() => {
    if (!courseId || !roundId || !playerId) return;
    CourseGPS.syncRound({ courseId, roundId, playerId, scores: JSON.parse(json) }).catch((e) => console.error("Shot tracker didn't sync", e));
  }, [courseId, roundId, playerId, json]);
}
