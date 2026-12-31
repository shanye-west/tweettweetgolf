#!/usr/bin/env python3
"""Build a course map JSON from OpenStreetMap. Standard library only.

    python3 build_course_map.py <course-id> out.json [cache.json]

Add a course to COURSES below. The app also needs the JSON in the Xcode project
and an entry in src/courseGps.ts. Print-outs are for checking against the
scorecard; always check the result on satellite imagery too.
Data (c) OpenStreetMap contributors, ODbL.
"""
import json, math, os, sys, urllib.parse, urllib.request

COURSES = {
    "torrey-pines-north": dict(
        name="Torrey Pines North",
        bbox=(32.885, -117.262, 32.920, -117.235),  # south, west, north, east
        boundary=("way", 35679009),                 # leisure=golf_course outline: a way or a relation
        # golf=hole way IDs, holes 1-18 in order. Explicit, because courses that
        # share a property repeat the same hole numbers.
        holes=[902999850, 892086593, 902998316, 892086595, 892086596, 902998315,
               902998314, 892086599, 892086600, 892086601, 903003227, 892086603,
               892086604, 903006040, 892086606, 892086607, 892086608, 903006041],
        tee_fixes={9: 849567002},                   # hole: golf=tee way to start its line at
        hazards=[("relation", 14367246)],           # canyons / water, as (type, id)
        no_hazard_edge={7, 8},                      # holes where that edge isn't a real hazard
    ),
    "torrey-pines-south": dict(
        name="Torrey Pines South",
        bbox=(32.885, -117.262, 32.920, -117.235),
        boundary=("relation", 21909524),
        holes=[695765684, 695765685, 695766707, 695766708, 695766709, 695766710,
               695766711, 695766712, 902987175, 695766714, 695766715, 695766716,
               695766717, 695766718, 695766719, 695766720, 695766721, 695766722],
        # 6: its line starts 26 yards behind the scorecard's back tee.
        # 10 stays at a 417-yard tee: the 454-yard back tee isn't mapped.
        tee_fixes={6: 35799917},
        hazards=[("relation", 14367246), ("way", 903083368)],  # canyons, pond on 18
        no_hazard_edge=set(),
    ),
}

YARD = 1.09361
def xy(p, o):
    """East/north yards of p from o."""
    k = math.cos(math.radians(o[0]))
    return (p[1] - o[1]) * 111320 * k * YARD, (p[0] - o[0]) * 110900 * YARD
def dist(a, b): return math.hypot(*xy(b, a))
def length(line): return sum(dist(a, b) for a, b in zip(line, line[1:]))
def from_line(p, line):
    best = math.inf
    pts = [xy(q, p) for q in line]
    for a, b in zip(pts, pts[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        t = max(0, min(1, -(a[0] * dx + a[1] * dy) / ((dx * dx + dy * dy) or 1)))
        best = min(best, math.hypot(a[0] + t * dx, a[1] + t * dy))
    return best
def inside(p, ring):
    r = False
    for a, b in zip(ring, ring[1:]):
        if (a[0] > p[0]) != (b[0] > p[0]) and p[1] < (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1]:
            r = not r
    return r
def crossing(p, q, a, b):
    """Fraction along p-q where it crosses a-b, or None."""
    q, a, b = xy(q, p), xy(a, p), xy(b, p)
    dx, dy = b[0] - a[0], b[1] - a[1]
    den = q[0] * dy - q[1] * dx
    if abs(den) < 1e-9: return None
    t, u = (a[0] * dy - a[1] * dx) / den, (a[0] * q[1] - a[1] * q[0]) / den
    return t if 0 <= t <= 1 and 0 <= u < 1 else None
def samples(line): return [[a[i] + (b[i] - a[i]) * t / 20 for i in (0, 1)] for a, b in zip(line, line[1:]) for t in range(21)]
def points(geometry): return [[g["lat"], g["lon"]] for g in geometry if g]

def outline(e):
    """Closed ring of a boundary way, or of a relation's outer ways joined end to end."""
    if e["type"] == "way": return points(e["geometry"])
    parts = [points(m["geometry"]) for m in e["members"] if m["role"] == "outer"]
    ring = parts.pop(0)
    while parts:
        part = next((p for p in parts if ring[-1] in (p[0], p[-1])), None)
        assert part, "the boundary's outer ways don't join into one ring"
        parts.remove(part)
        ring += (part if part[0] == ring[-1] else part[::-1])[1:]
    assert ring[0] == ring[-1], "the boundary isn't closed"
    return ring

def fetch(course, cache):
    if cache and os.path.exists(cache): return json.load(open(cache))["elements"]
    box = ",".join(map(str, course["bbox"]))
    extra = "".join(f"{kind}({i});" for kind, i in [course["boundary"], *course["hazards"]])
    # "out geom", not "out tags geom": the latter drops relation member shapes.
    query = f'[out:json][timeout:40];(way[golf~"^(hole|green|bunker|tee|fairway)$"]({box});relation[golf=fairway]({box});{extra});out geom;'
    request = urllib.request.Request("https://overpass-api.de/api/interpreter",
        data=urllib.parse.urlencode({"data": query}).encode(), headers={"User-Agent": "course-map-builder/1.0"})
    body = urllib.request.urlopen(request, timeout=55).read()
    if cache: open(cache, "wb").write(body)
    return json.loads(body)["elements"]

def main():
    course = COURSES[sys.argv[1]]
    elements = fetch(course, sys.argv[3] if len(sys.argv) > 3 else None)
    by_id = {(e["type"], e["id"]): e for e in elements}
    kind = lambda k: [points(e["geometry"]) for e in elements if e["type"] == "way" and e.get("tags", {}).get("golf") == k]
    boundary = outline(by_id[course["boundary"]])
    greens = [g for g in kind("green") if g[0] == g[-1]]
    holes = []
    for number, way in enumerate(course["holes"], 1):
        e = by_id["way", way]
        line = points(e["geometry"])
        assert e["tags"].get("ref") == str(number), f"way {way} is hole {e['tags'].get('ref')}, expected {number}"
        assert all(inside(p, boundary) for p in line), f"hole {number} leaves the course boundary"
        green = [g for g in greens if inside(line[-1], g)]
        assert len(green) == 1, f"hole {number}: {len(green)} greens at the end of its line"
        if number in course["tee_fixes"]:
            tee = points(by_id["way", course["tee_fixes"][number]]["geometry"])[:-1]
            line[0] = [round(sum(p[i] for p in tee) / len(tee), 7) for i in (0, 1)]
        holes.append({"number": number, "par": int(e["tags"]["par"]), "line": line, "green": green[0]})

    fairways = [r for e in elements if e.get("tags", {}).get("golf") == "fairway"
                for r in ([points(e["geometry"])] if e["type"] == "way" else
                          [points(m["geometry"]) for m in e["members"] if m["role"] == "outer" and m.get("geometry")]) if r[0] == r[-1]]
    bunkers = [b for b in kind("bunker") if b[0] == b[-1] and inside(b[0], boundary)]
    away = [[min(from_line(p, h["line"]) for p in b) for h in holes] for b in bunkers]
    rings = []
    for key in course["hazards"]:
        e = by_id[key]
        rings += [points(m["geometry"]) for m in e["members"] if m.get("geometry")] if key[0] == "relation" else [points(e["geometry"])]
    for i, h in enumerate(holes):
        line = h["line"]
        # In play: right by this hole's line, or near it and closest to this hole.
        h["bunkers"] = [b for b, d in zip(bunkers, away) if d[i] <= 15 or (d[i] <= 50 and d[i] <= min(d) + 5)]
        cuts = sorted((k + t, [round(p[j] + t * (q[j] - p[j]), 7) for j in (0, 1)])
                      for k, (p, q) in enumerate(zip(line, line[1:])) for ring in rings
                      for a, b in zip(ring, ring[1:]) if (t := crossing(p, q, a, b)) is not None)
        assert len(cuts) % 2 == 0, f"hole {h['number']} starts or ends inside a hazard: check it by hand"
        h["carries"] = [[cuts[j][1], cuts[j + 1][1]] for j in range(0, len(cuts), 2)]
        runs = []
        for ring in ([] if h["number"] in course["no_hazard_edge"] else rings):
            run = []
            for p in ring + [None]:
                if p and from_line(p, line) <= 80: run.append(p)
                else:
                    if len(run) > 1 and length(run) >= 30: runs.append(run)
                    run = []
        h["canyonEdges"] = runs
        u = xy(line[-1], line[-2]); n = math.hypot(*u)
        # For working out the lie of a marked shot.
        h["tees"] = [t for t in kind("tee") if t[0] == t[-1] and inside(t[0], boundary) and from_line(t[0], line) <= 30
                     and dist(t[0], line[0]) <= dist(t[0], line[-1])]
        h["fairways"] = [f for f in fairways if any(inside(p, f) for p in samples(line)) or any(from_line(p, line) <= 10 for p in f)]
        along = [(x * u[0] + y * u[1]) / n for x, y in (xy(p, line[-2]) for p in h["green"])]
        carries = [f"{dist(line[0], a):.0f}-{dist(line[0], b):.0f}" for a, b in h["carries"]]
        print(f"hole {h['number']:2} par {h['par']} length {length(line):.0f} green depth {max(along) - min(along):.0f} "
              f"bunkers {len(h['bunkers'])} tees {len(h['tees'])} fairways {len(h['fairways'])} carries from tee {carries}")
    unused = sum(min(d) > 50 for d in away)
    print(f"{len(bunkers)} bunkers on the course, {unused} not near any hole")
    json.dump({"id": sys.argv[1], "name": course["name"], "holes": holes}, open(sys.argv[2], "w"), separators=(",", ":"))

if __name__ == "__main__":
    if len(sys.argv) < 3 or sys.argv[1] not in COURSES: sys.exit(__doc__)
    main()
