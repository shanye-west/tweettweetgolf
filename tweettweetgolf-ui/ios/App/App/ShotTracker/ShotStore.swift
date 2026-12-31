import Foundation
import Observation

/// The shots of each round, saved on this phone only. Shared by the GPS
/// screen, the shot editor and Siri.
@available(iOS 18, *)
@MainActor @Observable
final class ShotStore {
    static let shared = ShotStore()

    /// The round on screen, or the one being played.
    private(set) var round: RoundLog?
    @ObservationIgnored private let folder: URL
    @ObservationIgnored private let defaults: UserDefaults
    private static let activeKey = "shotTracker.activeRound", activeAtKey = "shotTracker.activeAt"
    /// Siri only adds to a round used this recently.
    private static let activeFor: TimeInterval = 10 * 3600

    init(folder: URL = URL.applicationSupportDirectory.appending(path: "ShotTracker"), defaults: UserDefaults = .standard) {
        self.folder = folder
        self.defaults = defaults
        if let id = defaults.string(forKey: Self.activeKey) { round = load(id) }
    }

    /// The round being played now, or nil.
    var active: RoundLog? {
        guard let id = defaults.string(forKey: Self.activeKey), let at = defaults.object(forKey: Self.activeAtKey) as? Date,
              Date().timeIntervalSince(at) < Self.activeFor else { return nil }
        return round?.id == id ? round : load(id)
    }

    /// Switches back to the round being played, for Siri. Nil when there isn't one.
    func resume() -> RoundLog? {
        guard let active else { return nil }
        if round?.id != active.id { round = active }
        return active
    }

    /// Opens a round's shots: the app's round, or today's on this course.
    /// `playing` makes it the round Siri adds to; looking back at an old one doesn't.
    func open(courseId: String, roundId: String?, playerId: String?, playing: Bool = true) {
        if roundId == nil, let active, active.courseId == courseId { _ = resume(); return }
        let id = [roundId ?? "\(courseId)-\(Date().formatted(.iso8601.year().month().day()))", playerId].compactMap { $0 }.joined(separator: "_")
        if round?.id != id { round = load(id) ?? RoundLog(id: id, courseId: courseId, playerId: playerId) }
        guard playing else { return }
        defaults.set(id, forKey: Self.activeKey)
        defaults.set(Date(), forKey: Self.activeAtKey)
        save()
    }

    /// Scores from the app's scorecard, used to spot missing shots.
    func setScores(_ scores: [Int: Int]) {
        guard var round else { return }
        for hole in 1...18 where round.holes[hole]?.score != scores[hole] { round[hole].score = scores[hole] }
        if round != self.round { self.round = round; save() }
    }

    func setCurrent(_ hole: Int) {
        guard round != nil, round?.current != hole else { return }
        round?.current = hole
        save()
    }

    func update(_ hole: Int, _ change: (inout HoleLog) -> Void) {
        guard var round else { return }
        change(&round[hole])
        round.updated = Date()
        self.round = round
        if round.id == defaults.string(forKey: Self.activeKey), active != nil { defaults.set(Date(), forKey: Self.activeAtKey) }
        save()
    }

    // MARK: Talking

    struct Heard { let hole: Int; let log: HoleLog; let unread: [String] }

    /// Adds a spoken or typed description of a hole. Nil when it held no shots.
    func describe(_ text: String, hole fixed: Int? = nil, course: CourseMap) -> Heard? {
        guard let round else { return nil }
        let guess = fixed ?? round.holeToDescribe
        var read = ShotReader.hole(text, par: course.holes[guess - 1].par)
        let number = fixed ?? read.number ?? guess
        if number != guess { read = ShotReader.hole(text, par: course.holes[number - 1].par) }
        guard !read.shots.isEmpty else { return nil }
        update(number) { log in
            log.merge(read.shots, on: course.holes[number - 1])
            log.heard.append(text)
        }
        if fixed == nil, number != (round.current + 16) % 18 + 1 { setCurrent(number) }
        var log = self.round?[number] ?? HoleLog()
        if log.score == nil { log.score = read.score }
        return Heard(hole: number, log: log, unread: read.unread)
    }

    /// Adds one spoken ball position. Nil when it couldn't be read.
    func addShot(_ text: String, course: CourseMap) -> (hole: Int, shot: Shot, index: Int)? {
        guard let round else { return nil }
        let number = round.holeToAddShot, hole = course.holes[number - 1]
        guard let said = ShotReader.shot(text, par: hole.par, first: round[number].shots.isEmpty) else { return nil }
        var index = 0
        update(number) { index = $0.add(said, on: hole) }
        setCurrent(number)
        return (number, self.round![number].shots[index], index)
    }

    // MARK: Files

    private func file(_ id: String) -> URL {
        folder.appending(path: id.replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "-", options: .regularExpression) + ".json")
    }
    private func load(_ id: String) -> RoundLog? {
        (try? Data(contentsOf: file(id))).flatMap { try? JSONDecoder().decode(RoundLog.self, from: $0) }
    }
    private func save() {
        guard let round, let data = try? JSONEncoder().encode(round) else { return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // Readable while locked, so Siri works with the phone in a pocket.
        try? data.write(to: file(round.id), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

extension HoleLog {
    /// "tee shot, rough 150, bunker, 8 foot putt, 1 more putt"
    func summary(on hole: CourseHole) -> String {
        var parts: [String] = [], morePutts = 0
        for (i, shot) in shots.enumerated() {
            if shot.lie == .green, shot.feet == nil, i > 0, shots[i - 1].lie == .green { morePutts += 1; continue }
            parts.append(shot.summary(on: hole))
        }
        if morePutts > 0 { parts.append("\(morePutts) more putt\(morePutts == 1 ? "" : "s")") }
        return parts.joined(separator: ", ")
    }

    var gap: String? {
        guard let score, let missing, missing != 0 else { return nil }
        let n = abs(missing), shots = "shot\(n == 1 ? "" : "s")"
        return missing > 0 ? "Your card says \(score), so \(n) \(shots) \(n == 1 ? "is" : "are") missing."
            : "Your card says \(score), so there \(n == 1 ? "is" : "are") \(n) \(shots) too many."
    }
}

extension Shot {
    func summary(on hole: CourseHole) -> String {
        let text: String
        switch lie {
        case .tee: text = "tee shot"
        case .green: text = feet.map { "\($0) foot putt" } ?? "putt"
        default:
            let place = lie?.rawValue ?? "shot"
            text = feet.map { "\(place), \($0) feet" } ?? distance(on: hole).map { lie == nil ? "\($0) yards" : "\(place) \($0)" } ?? place
        }
        return penalty > 0 ? text + " plus a penalty" : text
    }
}
