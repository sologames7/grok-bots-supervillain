import AppKit
import SwiftUI
import QGUI

@main
struct QGApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var model = AppModel()

    var body: some Scene {
        MenuBarExtra {
            HUDView(
                snapshot: model.snapshot,
                now: model.now,
                statusLine: model.statusLine,
                onRefresh: { model.refreshNow() },
                onOpenSettings: {
                    NSApp.activate(ignoringOtherApps: true)
                    if #available(macOS 14.0, *) {
                        NSApp.sendAction(Selector(("showSettingsWindow:")), to: nil, from: nil)
                    } else {
                        NSApp.sendAction(Selector(("showPreferencesWindow:")), to: nil, from: nil)
                    }
                },
                onQuit: { model.quit() }
            )
            .onAppear {
                model.menuOpened()
            }
        } label: {
            MenuBarHungerLabel(hunger: model.snapshot.hunger)
                .onAppear { model.start() }
        }
        .menuBarExtraStyle(.window)

        Settings {
            SettingsView(
                url: $model.settingsURL,
                token: $model.settingsToken,
                intervalMinutes: $model.settingsIntervalMinutes,
                onSave: { model.saveSettings() }
            )
        }
    }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        // AppModel.start() is triggered from the first menu appearance and a delayed launch hook.
        DispatchQueue.main.async {
            NotificationCenter.default.post(name: .qgDidFinishLaunching, object: nil)
        }
    }
}

extension Notification.Name {
    static let qgDidFinishLaunching = Notification.Name("app.qg.menubar.didFinishLaunching")
}
