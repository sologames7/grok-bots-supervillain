import AppKit
import Foundation
import Network
import QGCore

@MainActor
final class SystemMonitor {
    private(set) var conditions = SystemConditions()
    var onChange: ((SystemConditions) -> Void)?

    private let pathMonitor = NWPathMonitor()
    private let pathQueue = DispatchQueue(label: "app.qg.menubar.path")
    private var observers: [NSObjectProtocol] = []
    private var distributed: [NSObjectProtocol] = []

    func start() {
        conditions.isLowPowerMode = ProcessInfo.processInfo.isLowPowerModeEnabled
        pathMonitor.pathUpdateHandler = { [weak self] path in
            Task { @MainActor in
                self?.update { $0.isOffline = path.status != .satisfied }
            }
        }
        pathMonitor.start(queue: pathQueue)

        let workspace = NSWorkspace.shared.notificationCenter
        observers.append(workspace.addObserver(forName: NSWorkspace.screensDidSleepNotification, object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isSleeping = true }
        })
        observers.append(workspace.addObserver(forName: NSWorkspace.screensDidWakeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isSleeping = false }
        })
        observers.append(workspace.addObserver(forName: NSWorkspace.willSleepNotification, object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isSleeping = true }
        })
        observers.append(workspace.addObserver(forName: NSWorkspace.didWakeNotification, object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isSleeping = false }
        })

        observers.append(NotificationCenter.default.addObserver(forName: .NSProcessInfoPowerStateDidChange, object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isLowPowerMode = ProcessInfo.processInfo.isLowPowerModeEnabled }
        })

        let dist = DistributedNotificationCenter.default()
        distributed.append(dist.addObserver(forName: NSNotification.Name("com.apple.screenIsLocked"), object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isScreenLocked = true }
        })
        distributed.append(dist.addObserver(forName: NSNotification.Name("com.apple.screenIsUnlocked"), object: nil, queue: .main) { [weak self] _ in
            self?.update { $0.isScreenLocked = false }
        })
    }

    func stop() {
        pathMonitor.cancel()
        observers.forEach { NSWorkspace.shared.notificationCenter.removeObserver($0) }
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        distributed.forEach { DistributedNotificationCenter.default().removeObserver($0) }
        observers.removeAll()
        distributed.removeAll()
    }

    private func update(_ mutate: (inout SystemConditions) -> Void) {
        var next = conditions
        mutate(&next)
        guard next != conditions else { return }
        conditions = next
        onChange?(next)
    }
}
