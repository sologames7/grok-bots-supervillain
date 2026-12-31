import AppKit
import Combine
import Foundation
import QGCore

@MainActor
final class AppModel: ObservableObject {
    @Published var snapshot: DashboardSnapshot
    @Published var statusLine: String = ""
    @Published var settingsURL: String
    @Published var settingsToken: String
    @Published var settingsIntervalMinutes: Double
    @Published var now: Date = Date()

    let settings: SettingsStore
    private let monitor = SystemMonitor()
    private let clock: any Clock
    private var timer: Timer?
    private var lastRefresh: Date?
    private var inFlight = false
    private var started = false

    init(
        settings: SettingsStore = SettingsStore(tokens: KeychainTokenStore()),
        clock: any Clock = SystemClock()
    ) {
        self.settings = settings
        self.clock = clock
        self.settingsURL = settings.dashboardURL
        self.settingsToken = settings.readToken() ?? ""
        self.settingsIntervalMinutes = settings.refreshIntervalSeconds / 60
        self.snapshot = DemoSource(now: clock.now()).snapshot()
        self.now = clock.now()
        DispatchQueue.main.async { [weak self] in
            self?.start()
        }
    }

    var policy: RefreshPolicy {
        RefreshPolicy(interval: settings.refreshIntervalSeconds, tolerance: RefreshPolicy.defaultTolerance)
    }

    func start() {
        guard !started else { return }
        started = true
        NSApp.setActivationPolicy(.accessory)
        monitor.onChange = { [weak self] _ in
            Task { @MainActor in
                self?.rescheduleTimer()
            }
        }
        monitor.start()
        Task { await refresh(reason: "démarrage") }
        rescheduleTimer()
    }

    func menuOpened() {
        now = clock.now()
        guard policy.shouldRefreshOnMenuOpen(conditions: monitor.conditions) else {
            statusLine = monitor.conditions.isOffline ? "Hors ligne" : statusLine
            return
        }
        Task { await refresh(reason: "menu") }
    }

    func refreshNow() {
        Task { await refresh(reason: "manuel") }
    }

    func saveSettings() {
        settings.dashboardURL = settingsURL
        settings.refreshIntervalSeconds = settingsIntervalMinutes * 60
        do {
            try settings.writeToken(settingsToken)
            statusLine = "Réglages enregistrés"
        } catch {
            statusLine = "Trousseau indisponible"
        }
        rescheduleTimer()
        Task { await refresh(reason: "réglages") }
    }

    func quit() {
        NSApp.terminate(nil)
    }

    private func currentSource() -> any DashboardSource {
        if settings.usesHTTP, let url = URL(string: settings.dashboardURL) {
            return HTTPSource(url: url, token: settings.readToken(), clock: clock)
        }
        return DemoSource(now: clock.now())
    }

    private func refresh(reason: String) async {
        guard !inFlight else { return }
        if monitor.conditions.isOffline && settings.usesHTTP {
            statusLine = "Hors ligne"
            return
        }
        inFlight = true
        defer { inFlight = false }
        do {
            snapshot = try await currentSource().fetch()
            lastRefresh = clock.now()
            now = clock.now()
            if snapshot.isDemo {
                statusLine = "Démo · \(reason)"
            } else {
                statusLine = "À jour · \(reason)"
            }
        } catch {
            statusLine = "Échec de lecture"
        }
    }

    private func rescheduleTimer() {
        timer?.invalidate()
        timer = nil
        let conditions = monitor.conditions
        if policy.isTimerPaused(conditions) {
            if conditions.isOffline {
                statusLine = "Hors ligne · pause"
            } else if conditions.isLowPowerMode {
                statusLine = "Économie d'énergie · pause"
            } else if conditions.isScreenLocked || conditions.isSleeping {
                statusLine = "Veille · pause"
            }
            return
        }
        let interval = settings.refreshIntervalSeconds
        let timer = Timer.scheduledTimer(withTimeInterval: interval, repeats: true) { [weak self] _ in
            Task { @MainActor in
                self?.timerFired()
            }
        }
        timer.tolerance = RefreshPolicy.defaultTolerance
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    private func timerFired() {
        now = clock.now()
        guard !policy.isTimerPaused(monitor.conditions) else {
            rescheduleTimer()
            return
        }
        Task { await refresh(reason: "périodique") }
    }
}
