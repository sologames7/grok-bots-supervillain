import XCTest
@testable import QGCore

final class SegmentTests: XCTestCase {
    func testDirectZeroToTen() {
        XCTAssertEqual(SegmentMath.filledSegments(from: 0), 0)
        XCTAssertEqual(SegmentMath.filledSegments(from: 2), 2)
        XCTAssertEqual(SegmentMath.filledSegments(from: 10), 10)
        XCTAssertEqual(SegmentMath.states(from: 3).filter { $0 }.count, 3)
        XCTAssertEqual(SegmentMath.states(from: 3).count, 10)
    }

    func testPercentAndBounds() {
        XCTAssertEqual(SegmentMath.filledSegments(from: 50), 5)
        XCTAssertEqual(SegmentMath.filledSegments(from: 100), 10)
        XCTAssertEqual(SegmentMath.filledSegments(from: -4), 0)
        XCTAssertEqual(SegmentMath.filledSegments(from: 140), 10)
        XCTAssertEqual(SegmentMath.filledSegments(from: nil), 0)
        XCTAssertEqual(SegmentMath.filledSegments(from: .nan), 0)
    }

    func testRounding() {
        XCTAssertEqual(SegmentMath.filledSegments(from: 2.4), 2)
        XCTAssertEqual(SegmentMath.filledSegments(from: 2.6), 3)
    }
}
