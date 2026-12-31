import XCTest
@testable import QGCore

final class DecodingTests: XCTestCase {
    func testMissingFieldsStayEmpty() {
        let snapshot = DashboardDecoding.decodeSnapshot(from: Data("{}".utf8))
        XCTAssertNil(snapshot.hunger)
        XCTAssertNil(snapshot.water)
        XCTAssertEqual(snapshot.inventory, [])
        XCTAssertNil(snapshot.mode)
        XCTAssertNil(snapshot.lucid)
        XCTAssertNil(snapshot.voiceFrom)
        XCTAssertEqual(snapshot.fleet.active, 0)
        XCTAssertTrue(snapshot.fleet.poles.isEmpty)
        XCTAssertNil(snapshot.usage.percent)
        XCTAssertNil(snapshot.usage.resetsAt)
        XCTAssertFalse(snapshot.isDemo)
    }

    func testPartialPayloadAndTypeCoercion() {
        let json = """
        {
          "hunger": "7",
          "water": 4,
          "inventory": ["Carnet", {"name": "Gourde"}, 12],
          "mode": "cyber cafe",
          "lucid": "oui",
          "voiceFrom": "08:30",
          "fleet": {
            "poles": [
              {"name": "Pôle A", "color": "violet", "count": "2"},
              {"color": "bleu", "count": 1}
            ]
          },
          "usage": { "percent": "41.5", "resetsAt": "2026-07-06" }
        }
        """.data(using: .utf8)!

        let snapshot = DashboardDecoding.decodeSnapshot(from: json)
        XCTAssertEqual(snapshot.hunger, 7)
        XCTAssertEqual(snapshot.water, 4)
        XCTAssertEqual(snapshot.inventory, ["Carnet", "Gourde", "12"])
        XCTAssertEqual(snapshot.mode, .cyberCafe)
        XCTAssertEqual(snapshot.lucid, true)
        XCTAssertEqual(snapshot.voiceFrom, "08:30")
        XCTAssertEqual(snapshot.fleet.active, 3)
        XCTAssertEqual(snapshot.fleet.poles.count, 2)
        XCTAssertEqual(snapshot.fleet.poles[0].color, .violet)
        XCTAssertEqual(snapshot.fleet.poles[1].color, .blue)
        XCTAssertEqual(snapshot.usage.percent, 41.5)
        XCTAssertNotNil(snapshot.usage.resetsAt)
    }

    func testUnknownAndInvalidJSONDoesNotThrow() {
        let garbage = DashboardDecoding.decodeSnapshot(from: Data("not-json".utf8))
        XCTAssertEqual(garbage.inventory, [])
        let array = DashboardDecoding.decodeSnapshot(from: Data("[1,2]".utf8))
        XCTAssertNil(array.hunger)
    }

    func testDemoSourceIsLabeled() async throws {
        let snapshot = try await DemoSource().fetch()
        XCTAssertTrue(snapshot.isDemo)
        XCTAssertEqual(snapshot.inventory.isEmpty, false)
        XCTAssertEqual(snapshot.fleet.poles.count, 7)
    }
}
