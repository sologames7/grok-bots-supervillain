import Foundation

public enum DashboardDecoding {
    public static func decodeSnapshot(from data: Data, fetchedAt: Date = Date()) -> DashboardSnapshot {
        guard let object = try? JSONSerialization.jsonObject(with: data) else {
            return DashboardSnapshot(fetchedAt: fetchedAt)
        }
        return decodeSnapshot(from: object, fetchedAt: fetchedAt)
    }

    public static func decodeSnapshot(from object: Any, fetchedAt: Date = Date()) -> DashboardSnapshot {
        guard let dict = object as? [String: Any] else {
            return DashboardSnapshot(fetchedAt: fetchedAt)
        }

        let inventory = decodeInventory(dict["inventory"])
        let fleet = decodeFleet(dict["fleet"])
        let usage = decodeUsage(dict["usage"])

        return DashboardSnapshot(
            hunger: flexibleDouble(dict["hunger"]),
            water: flexibleDouble(dict["water"]),
            inventory: inventory,
            mode: ContextMode.parse(flexibleString(dict["mode"])),
            lucid: flexibleBool(dict["lucid"]),
            voiceFrom: flexibleString(dict["voiceFrom"]),
            fleet: fleet,
            usage: usage,
            isDemo: false,
            fetchedAt: fetchedAt
        )
    }

    public static func flexibleDouble(_ value: Any?) -> Double? {
        switch value {
        case let number as NSNumber:
            return number.doubleValue
        case let string as String:
            let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: ",", with: ".")
            return Double(trimmed)
        default:
            return nil
        }
    }

    public static func flexibleInt(_ value: Any?) -> Int? {
        if let double = flexibleDouble(value) {
            return Int(double.rounded())
        }
        return nil
    }

    public static func flexibleBool(_ value: Any?) -> Bool? {
        switch value {
        case let bool as Bool:
            return bool
        case let number as NSNumber:
            return number.boolValue
        case let string as String:
            let folded = string.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if ["true", "1", "yes", "oui", "lucide", "lucid"].contains(folded) { return true }
            if ["false", "0", "no", "non", "autopilote", "autopilot"].contains(folded) { return false }
            return nil
        default:
            return nil
        }
    }

    public static func flexibleString(_ value: Any?) -> String? {
        switch value {
        case let string as String:
            let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : trimmed
        case let number as NSNumber:
            return number.stringValue
        default:
            return nil
        }
    }

    public static func decodeInventory(_ value: Any?) -> [String] {
        guard let array = value as? [Any] else { return [] }
        return array.compactMap { item in
            if let name = flexibleString(item) { return name }
            if let dict = item as? [String: Any] {
                return flexibleString(dict["name"]) ?? flexibleString(dict["label"]) ?? flexibleString(dict["id"])
            }
            return nil
        }
    }

    public static func decodeFleet(_ value: Any?) -> FleetSnapshot {
        guard let dict = value as? [String: Any] else { return FleetSnapshot() }
        let polesValue = dict["poles"] as? [Any] ?? []
        let poles: [FleetPole] = polesValue.compactMap { item in
            guard let pole = item as? [String: Any] else { return nil }
            let name = flexibleString(pole["name"]) ?? "Pôle"
            let color = PoleSwatch.parse(flexibleString(pole["color"]))
            let count = flexibleInt(pole["count"]) ?? 0
            return FleetPole(name: name, color: color, count: count)
        }
        let active = flexibleInt(dict["active"]) ?? poles.reduce(0) { $0 + $1.count }
        return FleetSnapshot(active: active, poles: poles)
    }

    public static func decodeUsage(_ value: Any?) -> UsageSnapshot {
        guard let dict = value as? [String: Any] else { return UsageSnapshot() }
        return UsageSnapshot(
            percent: flexibleDouble(dict["percent"]),
            resetsAt: flexibleDate(dict["resetsAt"])
        )
    }

    public static func flexibleDate(_ value: Any?) -> Date? {
        if let string = flexibleString(value) {
            let iso = ISO8601DateFormatter()
            iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
            if let date = iso.date(from: string) { return date }
            iso.formatOptions = [.withInternetDateTime]
            if let date = iso.date(from: string) { return date }
            let day = DateFormatter()
            day.locale = Locale(identifier: "en_US_POSIX")
            day.timeZone = TimeZone(secondsFromGMT: 0)
            day.dateFormat = "yyyy-MM-dd"
            return day.date(from: string)
        }
        if let seconds = flexibleDouble(value) {
            if seconds > 1_000_000_000_000 {
                return Date(timeIntervalSince1970: seconds / 1000)
            }
            if seconds > 1_000_000_000 {
                return Date(timeIntervalSince1970: seconds)
            }
        }
        return nil
    }
}
