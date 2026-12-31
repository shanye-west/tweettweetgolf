import { describe, expect, it } from "vitest";
import { GPS_COURSES, gpsCourseId } from "./courseGps";

describe("gpsCourseId", () => {
  it("recognises the Torrey Pines courses however they're named", () => {
    expect(gpsCourseId("Torrey Pines North")).toBe("torrey-pines-north");
    expect(gpsCourseId("Torrey Pines Golf Course - North Course")).toBe("torrey-pines-north");
    expect(gpsCourseId("Torrey Pines (South)")).toBe("torrey-pines-south");
    expect(gpsCourseId("TORREY PINES SOUTH")).toBe("torrey-pines-south");
  });

  it("doesn't guess", () => {
    for (const name of ["Torrey Pines", "Torrey Pines North/South", "Torrey Pines South/North", "Pine Hollow Golf Club", "South Course", ""]) {
      expect(gpsCourseId(name)).toBeNull();
    }
  });

  it("has a bundled map for every listed course", () => {
    const maps = import.meta.glob<{ id: string }>("../ios/App/App/CourseMaps/*.json", { eager: true });
    const ids = Object.values(maps).map((m) => m.id);
    expect(GPS_COURSES.map((c) => c.id).sort()).toEqual(ids.sort());
  });
});
