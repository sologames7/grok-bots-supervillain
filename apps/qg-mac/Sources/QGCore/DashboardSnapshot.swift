import Foundation

public enum PresenceMode: String, Equatable, Sendable {
    case lucid
    case autopilot

    public var label: String {
        switch self {
        case .lucid: return "lucide"
        case .autopilot: return "autopilote"
        }
    }
}

public enum ContextMode: String, Equatable, Sendable, CaseIterable {
    case prive = "Privé"
    case bureauEloigne = "Bureau éloigné"
    case cyberCafe = "Cyber café"
    case noTalking = "No talking"

    public static func parse(_ raw: String?) -> ContextMode? {
        guard let raw else { return nil }
        let folded = raw
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR"))
        switch folded {
        case "prive", "private", "privé":
            return .prive
        case "bureau eloigne", "bureau éloigné", "remote", "remote office", "bureau":
            return .bureauEloigne
        case "cyber cafe", "cyber café", "cafe", "café":
            return .cyberCafe
        case "no talking", "notalking", "silent", "silence", "muet":
            return .noTalking
        default:
            return ContextMode(rawValue: raw)
        }
    }
}

public enum PoleSwatch: String, Equatable, Sendable, CaseIterable {
    case violet
    case blue
    case orange
    case cyan
    case red
    case yellow
    case green

    public static func parse(_ raw: String?) -> PoleSwatch {
        guard let raw else { return .blue }
        let folded = raw
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR"))
        switch folded {
        case "violet", "purple": return .violet
        case "bleu", "blue": return .blue
        case "orange": return .orange
        case "cyan": return .cyan
        case "rouge", "red": return .red
        case "jaune", "yellow": return .yellow
        case "vert", "green": return .green
        default: return .blue
        }
    }
}

public struct FleetPole: Equatable, Sendable, Identifiable {
    public var id: String { "\(name)-\(color.rawValue)" }
    public var name: String
    public var color: PoleSwatch
    public var count: Int

    public init(name: String, color: PoleSwatch, count: Int) {
        self.name = name
        self.color = color
        self.count = max(0, count)
    }
}

public struct FleetSnapshot: Equatable, Sendable {
    public var active: Int
    public var poles: [FleetPole]

    public init(active: Int = 0, poles: [FleetPole] = []) {
        self.active = max(0, active)
        self.poles = poles
    }
}

public struct UsageSnapshot: Equatable, Sendable {
    public var percent: Double?
    public var resetsAt: Date?

    public init(percent: Double? = nil, resetsAt: Date? = nil) {
        self.percent = percent
        self.resetsAt = resetsAt
    }
}

public struct DashboardSnapshot: Equatable, Sendable {
    public var hunger: Double?
    public var water: Double?
    public var inventory: [String]
    public var mode: ContextMode?
    public var lucid: Bool?
    public var voiceFrom: String?
    public var fleet: FleetSnapshot
    public var usage: UsageSnapshot
    public var isDemo: Bool
    public var fetchedAt: Date?

    public init(
        hunger: Double? = nil,
        water: Double? = nil,
        inventory: [String] = [],
        mode: ContextMode? = nil,
        lucid: Bool? = nil,
        voiceFrom: String? = nil,
        fleet: FleetSnapshot = FleetSnapshot(),
        usage: UsageSnapshot = UsageSnapshot(),
        isDemo: Bool = false,
        fetchedAt: Date? = nil
    ) {
        self.hunger = hunger
        self.water = water
        self.inventory = inventory
        self.mode = mode
        self.lucid = lucid
        self.voiceFrom = voiceFrom
        self.fleet = fleet
        self.usage = usage
        self.isDemo = isDemo
        self.fetchedAt = fetchedAt
    }

    public var presence: PresenceMode {
        (lucid ?? false) ? .lucid : .autopilot
    }

    public static let empty = DashboardSnapshot()
}

public enum VoiceRule {
    public static let defaultStart = "08:30"

    public static func parseMinutes(_ raw: String?) -> Int {
        let value = (raw?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? defaultStart
        let parts = value.split(separator: ":")
        guard parts.count >= 2, let hour = Int(parts[0]), let minute = Int(parts[1]) else {
            return 8 * 60 + 30
        }
        return min(max(hour, 0), 23) * 60 + min(max(minute, 0), 59)
    }

    public static func isActive(voiceFrom: String?, now: Date, calendar: Calendar = .current) -> Bool {
        let start = parseMinutes(voiceFrom)
        let comps = calendar.dateComponents([.hour, .minute], from: now)
        let current = (comps.hour ?? 0) * 60 + (comps.minute ?? 0)
        return current >= start
    }
}
