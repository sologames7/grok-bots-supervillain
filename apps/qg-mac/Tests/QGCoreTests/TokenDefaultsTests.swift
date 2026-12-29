import XCTest
@testable import QGCore

final class TokenDefaultsTests: XCTestCase {
    func testTokenNeverWrittenToUserDefaults() throws {
        let suite = "qg.tests.\(UUID().uuidString)"
        guard let defaults = UserDefaults(suiteName: suite) else {
            return XCTFail("suite UserDefaults")
        }
        defaults.removePersistentDomain(forName: suite)

        let tokens = MemoryTokenStore()
        let settings = SettingsStore(defaults: defaults, tokens: tokens)
        let secret = "example-token-not-real"
        settings.dashboardURL = "https://example.invalid/qg.json"
        settings.refreshIntervalSeconds = 600
        try settings.writeToken(secret)

        XCTAssertEqual(settings.readToken(), secret)
        XCTAssertEqual(defaults.string(forKey: SettingsKey.dashboardURL), "https://example.invalid/qg.json")
        XCTAssertNil(defaults.object(forKey: "token"))
        XCTAssertNil(defaults.object(forKey: SettingsKey.tokenAccount))

        let snapshot = defaults.persistentDomain(forName: suite) ?? [:]
        for (key, value) in snapshot {
            let rendered = "\(value)"
            XCTAssertFalse(rendered.contains(secret), "secret leaked in defaults key \(key)")
            XCTAssertFalse(key.lowercased().contains("token"), "token-like defaults key \(key)")
        }
        XCTAssertEqual(Set(snapshot.keys), Set([SettingsKey.dashboardURL, SettingsKey.refreshIntervalSeconds]))

        defaults.removePersistentDomain(forName: suite)
    }

    func testEmptyURLKeepsDemoMode() {
        let suite = "qg.tests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defaults.removePersistentDomain(forName: suite)
        let settings = SettingsStore(defaults: defaults, tokens: MemoryTokenStore())
        XCTAssertFalse(settings.usesHTTP)
        settings.dashboardURL = "https://example.invalid/qg.json"
        XCTAssertTrue(settings.usesHTTP)
        defaults.removePersistentDomain(forName: suite)
    }
}
