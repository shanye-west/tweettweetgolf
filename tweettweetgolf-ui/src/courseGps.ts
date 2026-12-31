/**
 * Course GPS: a native full-screen hole map with live yardages, in the iPhone
 * app only (iOS 18+). The screen and the course maps live in ios/App/App
 * (CourseGPS/, CourseMaps/). Location never reaches this web code.
 */
import { useEffect, useState } from "react";
import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./native";

interface CourseGPSPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  open(options: { courseId: string }): Promise<void>;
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

export async function openCourseGps(courseId: GpsCourseId): Promise<void> {
  try {
    await CourseGPS.open({ courseId });
  } catch (e) {
    console.error("Course GPS didn't open", e);
  }
}
