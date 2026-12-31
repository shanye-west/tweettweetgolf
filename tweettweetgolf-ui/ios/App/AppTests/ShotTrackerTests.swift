import XCTest

final class ShotTrackerTests: XCTestCase {
    private func course(_ id: String = "torrey-pines-north") throws -> CourseMap {
        try XCTUnwrap(CourseMap.load(id: id, bundle: Bundle(for: Self.self)))
    }
    private func code(_ shots: [Shot]) -> String {
        let letters: [Lie?: String] = [.tee: "T", .fairway: "F", .rough: "R", .bunker: "B", .trees: "W", .fringe: "C", .green: "G", nil: "?"]
        return shots.map { letters[$0.lie]! + (($0.feet ?? $0.yards).map(String.init) ?? "") + ($0.penalty > 0 ? "+" : "") }.joined(separator: " ")
    }
    /// A spot some yards short of the green's center, along the last leg.
    private func short(_ yards: Double, of hole: CourseHole, side: Double = 0) -> GeoPoint {
        let from = hole.line[hole.line.count - 2], d = from.yards(from: hole.center), n = hypot(d.x, d.y)
        return hole.center.offset(x: d.x / n * yards - d.y / n * side, y: d.y / n * yards + d.x / n * side)
    }

    func testGolfTalk() {
        for example in golfTalk { XCTAssertEqual(code(ShotReader.hole(example.says, par: example.par).shots), example.shots, example.says) }
    }

    /// Every distance it saves was said.
    func testNeverInventsNumbers() {
        for example in golfTalk {
            let said = Set(ShotReader.normalize(example.says).split { !$0.isNumber }.compactMap { Int($0) })
            for shot in ShotReader.hole(example.says, par: example.par).shots {
                for n in [shot.yards, shot.feet].compactMap({ $0 }) { XCTAssertTrue(said.contains(n), "\(n) in \(example.says)") }
            }
        }
    }

    func testScoresHoleNumbersAndSpokenNumbers() {
        XCTAssertEqual(ShotReader.hole("hole 12, fairway, 150, on, two putts for par", par: 4).number, 12)
        XCTAssertEqual(ShotReader.hole("fairway, 150, on, two putts for par", par: 4).score, 4)
        XCTAssertEqual(ShotReader.hole("rough, bunker, on, two putts, double bogey", par: 4).score, 6)
        XCTAssertEqual(ShotReader.hole("fairway, on, 3 putts, made a 5", par: 4).score, 5)
        XCTAssertNil(ShotReader.hole("fairway, 150, made a 10 footer", par: 4).score)
        for (words, digits) in [("one fifty", "150"), ("a hundred and ten", "110"), ("one thirty five", "135"), ("twenty five", "25"), ("two oh", "2 oh"), ("eight", "8"), ("two hundred", "200")] {
            XCTAssertEqual(ShotReader.spellNumbers(words), digits)
        }
    }

    func testLiesFromTheMap() throws {
        for id in ["torrey-pines-north", "torrey-pines-south"] {
            for hole in try course(id).holes {
                XCTAssertEqual(hole.lie(at: hole.center, first: false), .green, "\(id) \(hole.number)")
                XCTAssertEqual(hole.lie(at: hole.tee, first: true), .tee, "\(id) \(hole.number)")
                XCTAssertGreaterThan(hole.tees.count, 1, "\(id) \(hole.number)")
                for bunker in hole.bunkers where CourseHole.contains(bunker, CourseHole.centroid(of: bunker)) {
                    XCTAssertEqual(hole.lie(at: CourseHole.centroid(of: bunker), first: false), .bunker, "\(id) \(hole.number)")
                }
                if hole.par > 3 {
                    XCTAssertFalse(hole.fairways.isEmpty)
                    for tee in hole.tees { XCTAssertEqual(hole.lie(at: CourseHole.centroid(of: tee), first: true), .tee) }
                }
            }
        }
    }

    func testMarksCountOnce() throws {
        let hole = try course().holes[0], now = Date()
        var log = HoleLog()
        XCTAssertEqual(log.mark(hole.tee, lie: .tee, on: hole, at: now), .added(0))
        XCTAssertEqual(log.mark(hole.tee.offset(x: 4, y: 4), lie: .rough, on: hole, at: now + 20), .duplicate(0))
        XCTAssertEqual(log.mark(short(150, of: hole), lie: .fairway, on: hole, at: now + 300), .added(1))
        // A chunk that went 10 yards, a few minutes later, is a new shot.
        XCTAssertEqual(log.mark(short(140, of: hole), lie: .fairway, on: hole, at: now + 500), .added(2))
        XCTAssertEqual(log.mark(short(5, of: hole), lie: .green, on: hole, at: now + 700), .added(3))
        XCTAssertEqual(log.mark(short(2, of: hole), lie: .green, on: hole, at: now + 1000), .duplicate(3))
        XCTAssertEqual(log.mark(short(2, of: hole), lie: .green, on: hole, at: now + 1001, force: true), .added(4))
        XCTAssertEqual(log.strokes, 5)
    }

    func testReteeIsATeeShot() throws {
        let hole = try course().holes[0], now = Date()
        var log = HoleLog()
        _ = log.mark(hole.tee, lie: .tee, on: hole, at: now)
        log.shots[0].penalty = 1
        XCTAssertEqual(log.mark(hole.tee.offset(x: 3, y: 0), lie: .rough, on: hole, at: now + 200), .added(1))
        XCTAssertEqual(log.shots[1].lie, .tee)
        XCTAssertEqual(log.strokes, 3)
    }

    func testTalkingAddsToMarks() throws {
        let hole = try course().holes[0], now = Date()
        var log = HoleLog()
        _ = log.mark(short(152, of: hole), lie: .fairway, on: hole, at: now)
        // Forgot the tee and the bunker; the player says rough where the map said fairway.
        log.merge(ShotReader.hole("drive in the right rough, 150 in, came up short in the bunker, out to 8 feet, two putts", par: 4).shots, on: hole)
        XCTAssertEqual(code(log.shots), "T R150 B G8 G")
        XCTAssertNotNil(log.shots[1].spot)
        // Saying it again corrects it instead of doubling it.
        log.merge(ShotReader.hole("drive in the right rough, 150 in, came up short in the bunker, out to 8 feet, three putts", par: 4).shots, on: hole)
        XCTAssertEqual(code(log.shots), "T R150 B G8 G G")
        // A marked shot the player forgot to mention stays, in order.
        var other = HoleLog()
        _ = other.mark(hole.tee, lie: .tee, on: hole, at: now)
        _ = other.mark(short(200, of: hole), lie: .rough, on: hole, at: now + 300)
        _ = other.mark(short(60, of: hole), lie: .rough, on: hole, at: now + 600)
        other.merge(ShotReader.hole("drive, 60 yards, on, 2 putts", par: 4).shots, on: hole)
        XCTAssertEqual(other.shots.map { $0.distance(on: hole).map { $0 / 10 } }, [41, 20, 6, nil, nil])
    }

    func testOneSpokenShotJoinsItsMark() throws {
        let hole = try course().holes[0], now = Date()
        var log = HoleLog()
        _ = log.mark(hole.tee, lie: .tee, on: hole, at: now)
        _ = log.mark(short(148, of: hole), lie: .fairway, on: hole, at: now + 300)
        XCTAssertEqual(log.add(Shot(lie: .rough, yards: 150), on: hole, at: now + 330), 1)
        XCTAssertEqual(code(log.shots), "T R150")
        XCTAssertEqual(log.add(Shot(lie: .bunker), on: hole, at: now + 900), 2)
        // Said first, then marked.
        XCTAssertEqual(log.mark(CourseHole.centroid(of: hole.bunkers[0]), lie: .bunker, on: hole, at: now + 910), .added(2))
        XCTAssertEqual(log.strokes, 3)
    }

    func testScoreGap() {
        var log = HoleLog(shots: ShotReader.hole("fairway, 150, on, two putts", par: 4).shots, score: 5)
        XCTAssertEqual(log.missing, 1)
        XCTAssertEqual(log.gap, "Your card says 5, so 1 shot is missing.")
        log.score = 4
        XCTAssertNil(log.gap)
        log.shots[0].penalty = 1
        XCTAssertEqual(log.gap, "Your card says 4, so there is 1 shot too many.")
    }

    func testWhichHole() {
        var round = RoundLog(id: "r", courseId: "torrey-pines-north")
        XCTAssertEqual(round.holeToDescribe, 1)
        round[1].described = true
        XCTAssertEqual(round.holeToDescribe, 2)
        // Finished 5; GPS already shows the 6th tee.
        round.current = 6
        round[5].shots = [Shot(lie: .tee), Shot(lie: .fairway)]
        round[6].shots = [Shot(lie: .tee)]
        XCTAssertEqual(round.holeToDescribe, 5)
        XCTAssertEqual(round.holeToAddShot, 6)
        // Once 6 has a score, 6 is the hole just played.
        round[6].score = 4
        XCTAssertEqual(round.holeToDescribe, 6)
    }

    @available(iOS 18, *)
    @MainActor func testStoreKeepsRoundsApartAndSaved() throws {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let suite = UUID().uuidString, defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { try? FileManager.default.removeItem(at: folder); defaults.removePersistentDomain(forName: suite) }
        let map = try course(), store = ShotStore(folder: folder, defaults: defaults)
        XCTAssertNil(store.resume())
        XCTAssertNil(store.describe("fairway", course: map))
        store.open(courseId: map.id, roundId: "today", playerId: "p1")
        store.setScores([1: 5])
        let heard = try XCTUnwrap(store.describe("fairway, 150, on, two putts", course: map))
        XCTAssertEqual(heard.hole, 1)
        XCTAssertEqual(heard.log.missing, 1)
        XCTAssertNil(store.describe("nice weather", course: map))
        XCTAssertEqual(store.addShot("150 from the rough", course: map)?.hole, 2)
        // Looking at an old round doesn't move Siri to it.
        store.open(courseId: map.id, roundId: "old", playerId: "p1", playing: false)
        XCTAssertEqual(store.round?.id, "old_p1")
        XCTAssertEqual(store.resume()?.id, "today_p1")
        XCTAssertEqual(store.round?.id, "today_p1")
        // Another launch.
        let again = ShotStore(folder: folder, defaults: defaults)
        XCTAssertEqual(again.round, store.round)
        XCTAssertEqual(code(try XCTUnwrap(again.round?[1].shots)), "T F150 G G")
        // Named holes win over the guess.
        XCTAssertEqual(again.describe("hole 9, fairway, on, 2 putts", course: map)?.hole, 9)
    }
}
