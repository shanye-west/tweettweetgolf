import Foundation

/// Where a ball was lying when a shot was hit.
enum Lie: String, Codable, CaseIterable {
    case tee, fairway, rough, bunker, trees, fringe, green
    var name: String { rawValue.capitalized }
}

/// One stroke, described by where it was hit from. Unknown parts stay nil; nothing is guessed.
struct Shot: Codable, Equatable, Identifiable {
    var id = UUID()
    var lie: Lie?
    /// Yards to the hole, when the player said or typed it. Otherwise it comes from the spot.
    var yards: Int?
    /// Length of a putt.
    var feet: Int?
    /// Where the ball was, when marked by GPS or placed on the map.
    var spot: GeoPoint?
    var markedAt: Date?
    /// Penalty strokes this shot cost (water, out of bounds, unplayable).
    var penalty = 0
    /// Came only from a spoken or typed description of the whole hole.
    var described = false

    /// Yards to the center of the green, or to what the player said.
    func distance(on hole: CourseHole) -> Int? {
        yards ?? spot.map { Int($0.distance(to: hole.center).rounded()) }
    }
}

struct HoleLog: Codable, Equatable {
    var shots: [Shot] = []
    /// Score from the app's scorecard.
    var score: Int?
    /// What the player said about the hole, newest last.
    var heard: [String] = []
    /// The whole hole has been talked through.
    var described = false

    var strokes: Int { shots.reduce(shots.count) { $0 + $1.penalty } }
    /// Strokes on the card with no shot here (negative: too many shots).
    var missing: Int? { score.map { $0 - strokes } }

    enum MarkResult: Equatable { case added(Int), duplicate(Int) }

    /// Adds a GPS mark. A second mark at the same ball counts once, and a mark
    /// at a ball just described by voice adds its spot to that shot.
    mutating func mark(_ spot: GeoPoint, lie: Lie, on hole: CourseHole, at time: Date = Date(), force: Bool = false) -> MarkResult {
        if !force, let i = shots.lastIndex(where: { $0.spot != nil }), let old = shots[i].spot, i == shots.count - 1 {
            let near = old.distance(to: spot) < 15
            let recent = shots[i].markedAt.map { time.timeIntervalSince($0) < 120 } ?? false
            if near && (recent || (lie == .green && shots[i].lie == .green)) { return .duplicate(i) }
        }
        // Back where the first tee shot was hit: a re-tee, not a ball in the rough.
        let retee = lie != .green && shots.first.map { $0.lie == .tee && ($0.spot ?? hole.tee).distance(to: spot) < 15 } ?? false
        let lie = retee ? .tee : lie
        let new = Shot(lie: lie, spot: spot, markedAt: time)
        if !force, let i = shots.indices.last, shots[i].spot == nil, Self.fit(shots[i], new, on: hole) > 1 {
            shots[i].spot = spot
            shots[i].markedAt = time
            shots[i].lie = shots[i].lie ?? lie
            return .added(i)
        }
        shots.append(new)
        return .added(shots.count - 1)
    }

    /// Adds one spoken shot, or adds its details to the ball just marked.
    mutating func add(_ said: Shot, on hole: CourseHole, at time: Date = Date()) -> Int {
        if let i = shots.indices.last, shots[i].spot != nil, shots[i].yards == nil,
           shots[i].markedAt.map({ time.timeIntervalSince($0) < 300 }) ?? false, Self.fit(shots[i], said, on: hole) > 0 {
            shots[i].take(said)
            return i
        }
        shots.append(said)
        return shots.count - 1
    }

    /// Combines a description of the whole hole with the shots already here.
    /// Matching shots merge, in order; the rest are kept. Describing the hole
    /// again replaces the earlier description.
    mutating func merge(_ said: [Shot], on hole: CourseHole) {
        let old = shots.filter { !$0.described || $0.spot != nil }
        let n = old.count, m = said.count
        // Best in-order pairing of old and said shots.
        var best = [[Double]](repeating: [Double](repeating: 0, count: m + 1), count: n + 1)
        for i in stride(from: n - 1, through: 0, by: -1) {
            for j in stride(from: m - 1, through: 0, by: -1) {
                let fit = Self.fit(old[i], said[j], on: hole)
                best[i][j] = max(best[i + 1][j], best[i][j + 1], fit > 0 ? fit + best[i + 1][j + 1] : 0)
            }
        }
        var i = 0, j = 0, result: [Shot] = []
        while i < n || j < m {
            if i < n, j < m {
                let fit = Self.fit(old[i], said[j], on: hole)
                if fit > 0, best[i][j] == fit + best[i + 1][j + 1] {
                    var shot = old[i]
                    shot.take(said[j])
                    result.append(shot); i += 1; j += 1
                    continue
                }
                let skipOld = best[i + 1][j], skipSaid = best[i][j + 1]
                // When either could come first, the one farther from the hole does.
                let oldFirst = skipOld != skipSaid ? skipOld > skipSaid
                    : (old[i].distance(on: hole) ?? 0) >= (said[j].distance(on: hole) ?? 0)
                if oldFirst { result.append(old[i]); i += 1 } else { result.append(said[j]); j += 1 }
            } else if i < n { result.append(old[i]); i += 1 } else { result.append(said[j]); j += 1 }
        }
        shots = result
        described = true
    }

    /// How well two records could be the same shot; 0 = they can't be.
    static func fit(_ a: Shot, _ b: Shot, on hole: CourseHole) -> Double {
        let onGreen = { (s: Shot) in s.lie == .green }
        if a.lie != nil, b.lie != nil, onGreen(a) != onGreen(b) || (a.lie == .tee) != (b.lie == .tee) { return 0 }
        var score = 1.0
        if let x = a.lie, let y = b.lie { score += x == y ? 1 : -0.5 }
        if onGreen(a) || onGreen(b) {
            if let x = a.feet, let y = b.feet { return abs(x - y) <= max(3, y / 3) ? score + 1 : 0 }
            return score
        }
        if a.lie != .tee, let x = a.distance(on: hole), let y = b.distance(on: hole) {
            let gap = Double(abs(x - y)), limit = max(20, 0.15 * Double(max(x, y)))
            if gap > limit { return 0 }
            score += 2 * (1 - gap / limit)
        }
        return max(score, 0.25)
    }
}

extension Shot {
    /// What the player says wins over what the map worked out.
    mutating func take(_ said: Shot) {
        lie = said.lie ?? lie
        yards = said.yards ?? yards
        feet = said.feet ?? feet
        penalty = max(penalty, said.penalty)
    }
}

/// One player's shots in one round. Kept on this phone only.
struct RoundLog: Codable, Equatable, Identifiable {
    /// The app round's id, or the course and day when there isn't one.
    let id: String
    let courseId: String
    var playerId: String?
    var updated = Date()
    /// The hole last looked at or logged.
    var current = 1
    var holes: [Int: HoleLog] = [:]

    subscript(hole: Int) -> HoleLog {
        get { holes[hole] ?? HoleLog() }
        set { holes[hole] = newValue }
    }

    /// The hole a description without a hole number is about: the one just
    /// finished, even if the next tee is already on screen.
    var holeToDescribe: Int {
        let hole = self[current]
        if hole.described { return current % 18 + 1 }
        let previous = (current + 16) % 18 + 1, before = self[previous]
        let started = !before.shots.isEmpty || before.score != nil || self[(previous + 16) % 18 + 1].described
        if hole.shots.count <= 1, hole.score == nil, started, !before.described { return previous }
        return current
    }

    /// The hole a single spoken shot is on.
    var holeToAddShot: Int { self[current].described ? current % 18 + 1 : current }
}

extension CourseHole {
    /// The lie at a spot, from the mapped outlines. Anything unmapped is rough.
    func lie(at spot: GeoPoint, first: Bool) -> Lie {
        let inside = { (outlines: [[GeoPoint]]) in outlines.contains { Self.contains($0, spot) } }
        if inside([green]) { return .green }
        if inside(bunkers) { return .bunker }
        if first, tees.contains(where: { Self.contains($0, spot) || Self.edgeDistance($0, spot) < 8 }) || spot.distance(to: tee) < 12 { return .tee }
        return inside(fairways) ? .fairway : .rough
    }

    static func contains(_ outline: [GeoPoint], _ spot: GeoPoint) -> Bool {
        var inside = false
        let points = outline.map { $0.yards(from: spot) }
        for (a, b) in zip(points, points.dropFirst()) where (a.y > 0) != (b.y > 0) {
            if a.x - a.y * (b.x - a.x) / (b.y - a.y) > 0 { inside.toggle() }
        }
        return inside
    }

    static func edgeDistance(_ outline: [GeoPoint], _ spot: GeoPoint) -> Double {
        CourseHole(number: 0, par: 0, line: outline, green: outline).yardsFromLine(spot)
    }
}
