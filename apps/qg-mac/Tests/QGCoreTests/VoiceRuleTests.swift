import XCTest
@testable import QGCore

final class VoiceRuleTests: XCTestCase {
    func testVoiceActiveFrom0830() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0)!

        let before = calendar.date(from: DateComponents(year: 2026, month: 6, day: 15, hour: 8, minute: 29))!
        let atStart = calendar.date(from: DateComponents(year: 2026, month: 6, day: 15, hour: 8, minute: 30))!
        XCTAssertFalse(VoiceRule.isActive(voiceFrom: "08:30", now: before, calendar: calendar))
        XCTAssertTrue(VoiceRule.isActive(voiceFrom: "08:30", now: atStart, calendar: calendar))
        XCTAssertTrue(VoiceRule.isActive(voiceFrom: nil, now: atStart, calendar: calendar))
    }
}
