import Foundation
import QGCore

public enum SnapshotScenes {
    public static let files: [(name: String, scene: DemoSource.Scene)] = [
        ("hunger-full", .hungerFull),
        ("hunger-low", .hungerLow),
        ("mode-lucide", .lucid),
        ("mode-autopilote", .autopilot)
    ]

    public static func snapshot(for scene: DemoSource.Scene, now: Date) -> DashboardSnapshot {
        DemoSource(scene: scene, now: now).snapshot()
    }
}
