import SwiftUI
import QGCore

enum HUDPalette {
    static let background = Color(red: 0.07, green: 0.08, blue: 0.09)
    static let panel = Color(red: 0.12, green: 0.13, blue: 0.15)
    static let stroke = Color.white.opacity(0.18)
    static let text = Color(red: 0.93, green: 0.94, blue: 0.90)
    static let muted = Color.white.opacity(0.55)
    static let hungerOn = Color(red: 0.86, green: 0.45, blue: 0.16)
    static let hungerOff = Color(red: 0.28, green: 0.18, blue: 0.10)
    static let waterOn = Color(red: 0.22, green: 0.55, blue: 0.86)
    static let waterOff = Color(red: 0.10, green: 0.18, blue: 0.28)
    static let demo = Color(red: 0.95, green: 0.78, blue: 0.22)
    static let lucid = Color(red: 0.35, green: 0.82, blue: 0.48)
    static let autopilot = Color(red: 0.95, green: 0.62, blue: 0.22)

    static func pole(_ swatch: PoleSwatch) -> Color {
        switch swatch {
        case .violet: return Color(red: 0.62, green: 0.38, blue: 0.90)
        case .blue: return Color(red: 0.28, green: 0.52, blue: 0.95)
        case .orange: return Color(red: 0.95, green: 0.55, blue: 0.18)
        case .cyan: return Color(red: 0.22, green: 0.82, blue: 0.86)
        case .red: return Color(red: 0.90, green: 0.28, blue: 0.28)
        case .yellow: return Color(red: 0.93, green: 0.82, blue: 0.22)
        case .green: return Color(red: 0.32, green: 0.78, blue: 0.38)
        }
    }
}
