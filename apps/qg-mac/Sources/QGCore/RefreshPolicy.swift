import Foundation

public struct SystemConditions: Equatable, Sendable {
    public var isLowPowerMode: Bool
    public var isScreenLocked: Bool
    public var isSleeping: Bool
    public var isOffline: Bool

    public init(
        isLowPowerMode: Bool = false,
        isScreenLocked: Bool = false,
        isSleeping: Bool = false,
        isOffline: Bool = false
    ) {
        self.isLowPowerMode = isLowPowerMode
        self.isScreenLocked = isScreenLocked
        self.isSleeping = isSleeping
        self.isOffline = isOffline
    }

    public static let nominal = SystemConditions()
}

public struct RefreshPolicy: Equatable, Sendable {
    public var interval: TimeInterval
    public var tolerance: TimeInterval

    public static let defaultInterval: TimeInterval = 10 * 60
    public static let defaultTolerance: TimeInterval = 60

    public init(
        interval: TimeInterval = RefreshPolicy.defaultInterval,
        tolerance: TimeInterval = RefreshPolicy.defaultTolerance
    ) {
        self.interval = max(60, interval)
        self.tolerance = max(0, tolerance)
    }

    /// Pause du timer périodique : économie d'énergie, écran verrouillé, veille, hors ligne.
    public func isTimerPaused(_ conditions: SystemConditions) -> Bool {
        conditions.isLowPowerMode
            || conditions.isScreenLocked
            || conditions.isSleeping
            || conditions.isOffline
    }

    public func shouldFireTimer(
        now: Date,
        lastRefresh: Date?,
        conditions: SystemConditions
    ) -> Bool {
        guard !isTimerPaused(conditions) else { return false }
        guard let lastRefresh else { return true }
        return now.timeIntervalSince(lastRefresh) + 0.000_1 >= interval
    }

    /// Ouverture du menu : rafraîchir tout de suite si le réseau est disponible.
    /// L'écran est alors déverrouillé ; le mode économie d'énergie n'empêche pas ce geste.
    public func shouldRefreshOnMenuOpen(conditions: SystemConditions) -> Bool {
        !conditions.isOffline && !conditions.isSleeping
    }
}

public protocol Clock: Sendable {
    func now() -> Date
}

public struct SystemClock: Clock {
    public init() {}
    public func now() -> Date { Date() }
}

public struct FixedClock: Clock {
    public var instant: Date
    public init(_ instant: Date) { self.instant = instant }
    public func now() -> Date { instant }
}
