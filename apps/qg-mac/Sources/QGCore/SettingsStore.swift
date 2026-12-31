import Foundation

public enum SettingsKey {
    public static let dashboardURL = "qg.dashboardURL"
    public static let refreshIntervalSeconds = "qg.refreshIntervalSeconds"
    public static let tokenAccount = "qg.dashboard.token"
    public static let tokenService = "app.qg.menubar"
}

public protocol TokenStoring: AnyObject {
    func readToken() -> String?
    func writeToken(_ token: String?) throws
}

public final class MemoryTokenStore: TokenStoring {
    private var token: String?

    public init(token: String? = nil) {
        self.token = token
    }

    public func readToken() -> String? { token }

    public func writeToken(_ token: String?) throws {
        let trimmed = token?.trimmingCharacters(in: .whitespacesAndNewlines)
        self.token = (trimmed?.isEmpty == false) ? trimmed : nil
    }
}

public final class SettingsStore {
    public static let defaultInterval: TimeInterval = RefreshPolicy.defaultInterval

    private let defaults: UserDefaults
    private let tokens: TokenStoring

    public init(defaults: UserDefaults = .standard, tokens: TokenStoring) {
        self.defaults = defaults
        self.tokens = tokens
    }

    public var dashboardURL: String {
        get { defaults.string(forKey: SettingsKey.dashboardURL) ?? "" }
        set {
            let trimmed = newValue.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty {
                defaults.removeObject(forKey: SettingsKey.dashboardURL)
            } else {
                defaults.set(trimmed, forKey: SettingsKey.dashboardURL)
            }
        }
    }

    public var refreshIntervalSeconds: TimeInterval {
        get {
            let stored = defaults.double(forKey: SettingsKey.refreshIntervalSeconds)
            return stored >= 60 ? stored : Self.defaultInterval
        }
        set {
            defaults.set(max(60, newValue), forKey: SettingsKey.refreshIntervalSeconds)
        }
    }

    public var usesHTTP: Bool {
        URL(string: dashboardURL)?.scheme?.hasPrefix("http") == true
    }

    public func readToken() -> String? {
        tokens.readToken()
    }

    public func writeToken(_ token: String?) throws {
        try tokens.writeToken(token)
    }

    /// Instantané des clés UserDefaults, utile pour vérifier qu'aucun jeton n'y figure.
    public func defaultsSnapshot() -> [String: Any] {
        defaults.dictionaryRepresentation()
    }
}
