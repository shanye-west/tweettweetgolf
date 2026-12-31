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
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise)
    ]

    /// The screen's map needs iOS 18; the rest of the app runs on iOS 15.
    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 18, *) { call.resolve(["available": true]) } else { call.resolve(["available": false]) }
    }

    @objc func open(_ call: CAPPluginCall) {
        guard #available(iOS 18, *) else { return call.unavailable("Course GPS needs iOS 18.") }
        let id = call.getString("courseId") ?? ""
        Task { @MainActor [weak self] in
            guard let presenter = self?.bridge?.viewController, presenter.presentedViewController == nil else {
                return call.reject("Course GPS can't open right now.")
            }
            guard let course = CourseMap.load(id: id) else { return call.reject("No GPS map for this course.") }
            let screen = UIHostingController(rootView: CourseGPSView(course: course) { [weak presenter] in
                presenter?.dismiss(animated: true)
            })
            screen.modalPresentationStyle = .fullScreen
            // preferredColorScheme alone didn't take effect here; gray text turned unreadable.
            screen.overrideUserInterfaceStyle = .dark
            presenter.present(screen, animated: true)
            call.resolve()
        }
    }
}
