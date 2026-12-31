import Foundation

public enum SegmentMath {
    public static let segmentCount = 10

    /// Convertit une valeur brute en nombre de segments allumés (0...10).
    /// - 0...10 : segments directs
    /// - 10...100 : pourcentage, converti en 10 segments
    /// - hors bornes : borné
    public static func filledSegments(from value: Double?) -> Int {
        guard let value, value.isFinite else { return 0 }
        let clamped: Double
        if value <= 0 {
            clamped = 0
        } else if value <= Double(segmentCount) {
            clamped = value
        } else if value <= 100 {
            clamped = (value / 100.0) * Double(segmentCount)
        } else {
            clamped = Double(segmentCount)
        }
        return min(segmentCount, max(0, Int(clamped.rounded())))
    }

    public static func states(from value: Double?) -> [Bool] {
        let filled = filledSegments(from: value)
        return (0..<segmentCount).map { $0 < filled }
    }
}
