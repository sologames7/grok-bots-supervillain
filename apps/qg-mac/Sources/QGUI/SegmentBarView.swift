import SwiftUI
import QGCore

struct SegmentBarView: View {
    let title: String
    let value: Double?
    let onColor: Color
    let offColor: Color

    var body: some View {
        let filled = SegmentMath.filledSegments(from: value)
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title)
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
                Spacer()
                Text("\(filled)/\(SegmentMath.segmentCount)")
                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                    .foregroundStyle(HUDPalette.text)
            }
            HStack(spacing: 3) {
                ForEach(0..<SegmentMath.segmentCount, id: \.self) { index in
                    RoundedRectangle(cornerRadius: 1.5, style: .continuous)
                        .fill(index < filled ? onColor : offColor)
                        .overlay(
                            RoundedRectangle(cornerRadius: 1.5, style: .continuous)
                                .stroke(Color.black.opacity(0.45), lineWidth: 1)
                        )
                        .frame(height: 12)
                }
            }
        }
    }
}

struct InventoryRow: View {
    let items: [String]

    var body: some View {
        if !items.isEmpty {
            HStack(spacing: 4) {
                ForEach(Array(items.prefix(8).enumerated()), id: \.offset) { _, item in
                    Text(shortLabel(item))
                        .font(.system(size: 8, weight: .bold, design: .monospaced))
                        .foregroundStyle(HUDPalette.text)
                        .frame(width: 28, height: 28)
                        .background(HUDPalette.panel)
                        .overlay(
                            RoundedRectangle(cornerRadius: 2)
                                .stroke(HUDPalette.stroke, lineWidth: 1)
                        )
                        .help(item)
                }
                Spacer(minLength: 0)
            }
        }
    }

    private func shortLabel(_ item: String) -> String {
        String(item.prefix(2)).uppercased()
    }
}
