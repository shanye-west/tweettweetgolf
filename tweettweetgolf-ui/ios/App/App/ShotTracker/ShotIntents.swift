import AppIntents

/// "Hey Siri, log my hole in Tweet Tweet." Siri asks what happened, then says
/// back what was saved. Uses only what's said: the phone may be in the cart,
/// so its location isn't the ball's.
@available(iOS 18, *)
struct LogHoleIntent: AppIntent {
    static let title: LocalizedStringResource = "Log a Hole"
    static let description = IntentDescription("Describe how you played a hole and save its shots.")

    @Parameter(title: "What happened", requestValueDialog: "What happened on the hole?")
    var story: String

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = ShotStore.shared
        guard let round = store.resume(), let course = CourseMap.load(id: round.courseId) else { return .result(dialog: "\(ShotTalk.noRound)") }
        guard let heard = store.describe(story, course: course) else {
            return .result(dialog: "I couldn't find any shots in that, so nothing was saved.")
        }
        return .result(dialog: "\(ShotTalk.reply(heard, on: course))")
    }
}

/// "Hey Siri, log my shot in Tweet Tweet."
@available(iOS 18, *)
struct LogShotIntent: AppIntent {
    static let title: LocalizedStringResource = "Log a Shot"
    static let description = IntentDescription("Say where your ball is, such as 150 from the right rough.")

    @Parameter(title: "Where's your ball", requestValueDialog: "Where's your ball?")
    var place: String

    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = ShotStore.shared
        guard let round = store.resume(), let course = CourseMap.load(id: round.courseId) else { return .result(dialog: "\(ShotTalk.noRound)") }
        guard let added = store.addShot(place, course: course) else {
            return .result(dialog: "I didn't catch a distance or a lie, so nothing was saved.")
        }
        return .result(dialog: "Hole \(added.hole), shot \(added.index + 1): \(added.shot.summary(on: course.holes[added.hole - 1])).")
    }
}

@available(iOS 18, *)
enum ShotTalk {
    static let noRound = "Open your scorecard or Course GPS in Tweet Tweet first, so I know which course you're on."

    @MainActor static func reply(_ heard: ShotStore.Heard, on course: CourseMap) -> String {
        var text = "Hole \(heard.hole), \(heard.log.strokes) stroke\(heard.log.strokes == 1 ? "" : "s"): \(heard.log.summary(on: course.holes[heard.hole - 1]))."
        if let gap = heard.log.gap { text += " " + gap }
        if !heard.unread.isEmpty { text += " I didn't catch: \(heard.unread.joined(separator: ", "))." }
        return text
    }
}

@available(iOS 18, *)
struct ShotShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: LogHoleIntent(), phrases: [
            "Log my hole in \(.applicationName)", "Log a hole in \(.applicationName)", "Log hole in \(.applicationName)",
            "Log the hole in \(.applicationName)", "Log my last hole in \(.applicationName)",
        ], shortTitle: "Log a Hole", systemImageName: "flag")
        AppShortcut(intent: LogShotIntent(), phrases: [
            "Log my shot in \(.applicationName)", "Log a shot in \(.applicationName)", "Log shot in \(.applicationName)",
            "Mark my shot in \(.applicationName)", "Add a shot in \(.applicationName)",
        ], shortTitle: "Log a Shot", systemImageName: "scope")
    }
}
