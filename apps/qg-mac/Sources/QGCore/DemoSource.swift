import Foundation

public struct DemoSource: DashboardSource {
    public enum Scene: String, Sendable, CaseIterable {
        case hungerFull
        case hungerLow
        case lucid
        case autopilot
        case standard
    }

    public var scene: Scene
    public var now: Date

    public init(scene: Scene = .standard, now: Date = Date()) {
        self.scene = scene
        self.now = now
    }

    public func fetch() async throws -> DashboardSnapshot {
        snapshot()
    }

    public func snapshot() -> DashboardSnapshot {
        var hunger = 8.0
        var water = 7.0
        var lucid = true
        var mode = ContextMode.prive

        switch scene {
        case .hungerFull:
            hunger = 10
            water = 10
            lucid = true
        case .hungerLow:
            hunger = 2
            water = 3
            lucid = false
            mode = .cyberCafe
        case .lucid:
            hunger = 7
            water = 6
            lucid = true
            mode = .bureauEloigne
        case .autopilot:
            hunger = 6
            water = 5
            lucid = false
            mode = .noTalking
        case .standard:
            break
        }

        return DashboardSnapshot(
            hunger: hunger,
            water: water,
            inventory: ["Carnet", "Gourde", "Badge", "Câble"],
            mode: mode,
            lucid: lucid,
            voiceFrom: VoiceRule.defaultStart,
            fleet: FleetSnapshot(
                active: 11,
                poles: [
                    FleetPole(name: "Pôle A", color: .violet, count: 2),
                    FleetPole(name: "Pôle B", color: .blue, count: 2),
                    FleetPole(name: "Pôle C", color: .orange, count: 1),
                    FleetPole(name: "Pôle D", color: .cyan, count: 2),
                    FleetPole(name: "Pôle E", color: .red, count: 1),
                    FleetPole(name: "Pôle F", color: .yellow, count: 1),
                    FleetPole(name: "Pôle G", color: .green, count: 2)
                ]
            ),
            usage: UsageSnapshot(
                percent: 37,
                resetsAt: nextMonday(from: now)
            ),
            isDemo: true,
            fetchedAt: now
        )
    }

    private func nextMonday(from date: Date) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
        let weekday = calendar.component(.weekday, from: date)
        let daysUntilMonday = (9 - weekday) % 7
        let delta = daysUntilMonday == 0 ? 7 : daysUntilMonday
        return calendar.date(byAdding: .day, value: delta, to: calendar.startOfDay(for: date)) ?? date
    }
}
