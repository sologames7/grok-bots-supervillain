import XCTest
@testable import QGCore

final class RefreshPolicyTests: XCTestCase {
    func testDefaultIntervalAndTolerance() {
        let policy = RefreshPolicy()
        XCTAssertEqual(policy.interval, 600)
        XCTAssertEqual(policy.tolerance, 60)
    }

    func testPauseOnLowPowerLockSleepAndOffline() {
        let policy = RefreshPolicy()
        XCTAssertTrue(policy.isTimerPaused(SystemConditions(isLowPowerMode: true)))
        XCTAssertTrue(policy.isTimerPaused(SystemConditions(isScreenLocked: true)))
        XCTAssertTrue(policy.isTimerPaused(SystemConditions(isSleeping: true)))
        XCTAssertTrue(policy.isTimerPaused(SystemConditions(isOffline: true)))
        XCTAssertFalse(policy.isTimerPaused(.nominal))
    }

    func testTimerUsesInjectedClock() {
        let policy = RefreshPolicy(interval: 600, tolerance: 60)
        let start = Date(timeIntervalSince1970: 1_000_000)
        let clock = FixedClock(start)
        XCTAssertTrue(policy.shouldFireTimer(now: clock.now(), lastRefresh: nil, conditions: .nominal))

        let later = FixedClock(start.addingTimeInterval(599))
        XCTAssertFalse(policy.shouldFireTimer(now: later.now(), lastRefresh: start, conditions: .nominal))

        let due = FixedClock(start.addingTimeInterval(600))
        XCTAssertTrue(policy.shouldFireTimer(now: due.now(), lastRefresh: start, conditions: .nominal))

        XCTAssertFalse(
            policy.shouldFireTimer(
                now: due.now(),
                lastRefresh: start,
                conditions: SystemConditions(isLowPowerMode: true)
            )
        )
    }

    func testMenuOpenRefreshesUnlessOfflineOrAsleep() {
        let policy = RefreshPolicy()
        XCTAssertTrue(policy.shouldRefreshOnMenuOpen(conditions: .nominal))
        XCTAssertTrue(policy.shouldRefreshOnMenuOpen(conditions: SystemConditions(isLowPowerMode: true)))
        XCTAssertFalse(policy.shouldRefreshOnMenuOpen(conditions: SystemConditions(isOffline: true)))
        XCTAssertFalse(policy.shouldRefreshOnMenuOpen(conditions: SystemConditions(isSleeping: true)))
    }
}
