import Capacitor
import SwiftUI
import UIKit

/// Opens the native Course GPS screen from the web app (src/courseGps.ts).
/// Registered in BouncyBridgeViewController, since it isn't an npm plugin.
@objc(CourseGPSPlugin)
class CourseGPSPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "CourseGPSPlugin"
    let jsName = "CourseGPS"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncRound", returnType: CAPPluginReturnPromise)
    ]

    /// The screen's map needs iOS 18; the rest of the app runs on iOS 15.
    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 18, *) { call.resolve(["available": true]) } else { call.resolve(["available": false]) }
    }

    @objc func open(_ call: CAPPluginCall) {
        guard #available(iOS 18, *) else { return call.unavailable("Course GPS needs iOS 18.") }
        let id = call.getString("courseId") ?? ""
        let roundId = call.getString("roundId"), playerId = call.getString("playerId")
        let shotsOnly = call.getBool("shots") ?? false, playing = call.getBool("playing") ?? true
        let scores = Self.scores(call)
        Task { @MainActor [weak self] in
            guard let presenter = self?.bridge?.viewController, presenter.presentedViewController == nil else {
                return call.reject("Course GPS can't open right now.")
            }
            guard let course = CourseMap.load(id: id) else { return call.reject("No GPS map for this course.") }
            let store = ShotStore.shared
            store.open(courseId: id, roundId: roundId, playerId: playerId, playing: playing)
            if let scores { store.setScores(scores) }
            let close = { [weak presenter] in presenter?.dismiss(animated: true) ?? () }
            let screen = UIHostingController(rootView: Group {
                if shotsOnly {
                    HoleShotsView(course: course, store: store, index: (store.round?.current ?? 1) - 1, close: close)
                } else {
                    CourseGPSView(course: course, store: store, close: close)
                }
            })
            screen.modalPresentationStyle = .fullScreen
            // preferredColorScheme alone didn't take effect here; gray text turned unreadable.
            screen.overrideUserInterfaceStyle = .dark
            presenter.present(screen, animated: true)
            call.resolve()
        }
    }

    private static func scores(_ call: CAPPluginCall) -> [Int: Int]? {
        guard let object = call.getObject("scores") else { return nil }
        var scores: [Int: Int] = [:]
        for (hole, score) in object {
            if let hole = Int(hole), (1...18).contains(hole), let score = score as? Int { scores[hole] = score }
        }
        return scores
    }

    /// Tells the shot tracker which round is being played and its scores, so
    /// Siri works without opening GPS and missing shots can be spotted.
    @objc func syncRound(_ call: CAPPluginCall) {
        guard #available(iOS 18, *) else { return call.resolve() }
        guard let courseId = call.getString("courseId"), let roundId = call.getString("roundId"), let playerId = call.getString("playerId") else {
            return call.reject("Missing round.")
        }
        let scores = Self.scores(call) ?? [:]
        Task { @MainActor in
            ShotStore.shared.open(courseId: courseId, roundId: roundId, playerId: playerId)
            ShotStore.shared.setScores(scores)
            call.resolve()
        }
    }
}
