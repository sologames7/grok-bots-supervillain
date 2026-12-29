import SwiftUI
import QGCore

public struct HUDView: View {
    public var snapshot: DashboardSnapshot
    public var now: Date
    public var statusLine: String
    public var showChrome: Bool
    public var onRefresh: (() -> Void)?
    public var onOpenSettings: (() -> Void)?
    public var onQuit: (() -> Void)?

    public init(
        snapshot: DashboardSnapshot,
        now: Date = Date(),
        statusLine: String = "",
        showChrome: Bool = true,
        onRefresh: (() -> Void)? = nil,
        onOpenSettings: (() -> Void)? = nil,
        onQuit: (() -> Void)? = nil
    ) {
        self.snapshot = snapshot
        self.now = now
        self.statusLine = statusLine
        self.showChrome = showChrome
        self.onRefresh = onRefresh
        self.onOpenSettings = onOpenSettings
        self.onQuit = onQuit
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            header
            vitals
            InventoryRow(items: snapshot.inventory)
            modeBlock
            fleetBlock
            if !statusLine.isEmpty {
                Text(statusLine)
                    .font(.system(size: 10, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
            }
            if showChrome {
                chrome
            }
        }
        .padding(12)
        .frame(width: 300, alignment: .leading)
        .background(HUDPalette.background)
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(HUDPalette.stroke, lineWidth: 1)
        )
    }

    private var header: some View {
        HStack {
            Text("QG")
                .font(.system(size: 16, weight: .heavy, design: .monospaced))
                .foregroundStyle(HUDPalette.text)
            Spacer()
            if snapshot.isDemo {
                Text("Démo")
                    .font(.system(size: 10, weight: .bold, design: .monospaced))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(HUDPalette.demo.opacity(0.2))
                    .foregroundStyle(HUDPalette.demo)
                    .overlay(
                        RoundedRectangle(cornerRadius: 3)
                            .stroke(HUDPalette.demo.opacity(0.7), lineWidth: 1)
                    )
            }
        }
    }

    private var vitals: some View {
        VStack(alignment: .leading, spacing: 8) {
            SegmentBarView(
                title: "FAIM",
                value: snapshot.hunger,
                onColor: HUDPalette.hungerOn,
                offColor: HUDPalette.hungerOff
            )
            SegmentBarView(
                title: "EAU",
                value: snapshot.water,
                onColor: HUDPalette.waterOn,
                offColor: HUDPalette.waterOff
            )
        }
        .padding(8)
        .background(HUDPalette.panel)
    }

    private var modeBlock: some View {
        let voiceFrom = snapshot.voiceFrom ?? VoiceRule.defaultStart
        let voiceOn = VoiceRule.isActive(voiceFrom: voiceFrom, now: now)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 6) {
                badge(snapshot.presence.label.uppercased(), color: snapshot.presence == .lucid ? HUDPalette.lucid : HUDPalette.autopilot)
                if let mode = snapshot.mode {
                    badge(mode.rawValue, color: HUDPalette.waterOn)
                }
            }
            Text(voiceOn ? "Voix active depuis \(voiceFrom)" : "Voix à partir de \(voiceFrom)")
                .font(.system(size: 11, design: .monospaced))
                .foregroundStyle(HUDPalette.muted)
        }
    }

    private var fleetBlock: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Text("FLOTTE")
                    .font(.system(size: 11, weight: .semibold, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
                Spacer()
                Text("\(snapshot.fleet.active) actifs")
                    .font(.system(size: 11, weight: .bold, design: .monospaced))
                    .foregroundStyle(HUDPalette.text)
            }
            if snapshot.fleet.poles.isEmpty {
                Text("Aucun pôle")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(snapshot.fleet.poles) { pole in
                        HStack(spacing: 6) {
                            RoundedRectangle(cornerRadius: 1)
                                .fill(HUDPalette.pole(pole.color))
                                .frame(width: 10, height: 10)
                            Text(pole.name)
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(HUDPalette.text)
                            Spacer()
                            Text("\(pole.count)")
                                .font(.system(size: 11, weight: .bold, design: .monospaced))
                                .foregroundStyle(HUDPalette.text)
                        }
                    }
                }
            }
            HStack {
                Text(usageLabel)
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
                Spacer()
                Text(resetLabel)
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(HUDPalette.muted)
            }
        }
        .padding(8)
        .background(HUDPalette.panel)
    }

    private var chrome: some View {
        HStack {
            Button("Actualiser") { onRefresh?() }
            Spacer()
            Button("Réglages") { onOpenSettings?() }
            Button("Quitter") { onQuit?() }
        }
        .buttonStyle(.plain)
        .font(.system(size: 11, weight: .semibold, design: .monospaced))
        .foregroundStyle(HUDPalette.text)
    }

    private func badge(_ text: String, color: Color) -> some View {
        Text(text)
            .font(.system(size: 10, weight: .bold, design: .monospaced))
            .padding(.horizontal, 6)
            .padding(.vertical, 3)
            .foregroundStyle(color)
            .overlay(
                RoundedRectangle(cornerRadius: 3)
                    .stroke(color.opacity(0.8), lineWidth: 1)
            )
    }

    private var usageLabel: String {
        if let percent = snapshot.usage.percent {
            return String(format: "Usage %.0f %%", percent)
        }
        return "Usage —"
    }

    private var resetLabel: String {
        guard let date = snapshot.usage.resetsAt else { return "Reset —" }
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "fr_FR")
        formatter.dateFormat = "d MMM"
        return "Reset \(formatter.string(from: date))"
    }
}

public struct MenuBarHungerLabel: View {
    public var hunger: Double?

    public init(hunger: Double?) {
        self.hunger = hunger
    }

    public var body: some View {
        let filled = SegmentMath.filledSegments(from: hunger)
        HStack(spacing: 1) {
            ForEach(0..<SegmentMath.segmentCount, id: \.self) { index in
                Rectangle()
                    .fill(index < filled ? Color.primary : Color.primary.opacity(0.25))
                    .frame(width: 3, height: 8)
            }
        }
        .padding(.horizontal, 2)
        .accessibilityLabel("Faim \(filled) sur 10")
    }
}
