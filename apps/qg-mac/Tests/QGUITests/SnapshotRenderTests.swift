import AppKit
import Metal
import SwiftUI
import XCTest
import QGCore
import QGUI

final class SnapshotRenderTests: XCTestCase {
    @MainActor
    func testImageRendererWritesDemoPNGs() throws {
        // Les runners Intel GitHub peuvent faire planter Metal dans ImageRenderer.
        try XCTSkipIf(
            MTLCreateSystemDefaultDevice() == nil,
            "ImageRenderer exige un périphérique Metal"
        )
        let output = FileManager.default.temporaryDirectory.appendingPathComponent("qg-snapshots-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: output) }

        let now = ISO8601DateFormatter().date(from: "2026-06-15T10:00:00Z") ?? Date()
        for item in SnapshotScenes.files {
            let view = HUDView(
                snapshot: SnapshotScenes.snapshot(for: item.scene, now: now),
                now: now,
                statusLine: "Démo",
                showChrome: false
            )
            let renderer = ImageRenderer(content: view)
            renderer.scale = 2
            guard let image = renderer.nsImage,
                  let tiff = image.tiffRepresentation,
                  let rep = NSBitmapImageRep(data: tiff),
                  let png = rep.representation(using: .png, properties: [:]) else {
                return XCTFail("ImageRenderer failed for \(item.name)")
            }
            XCTAssertGreaterThan(png.count, 100)
            try png.write(to: output.appendingPathComponent("\(item.name).png"))
        }

        let written = try FileManager.default.contentsOfDirectory(atPath: output.path).sorted()
        XCTAssertEqual(written, [
            "hunger-full.png",
            "hunger-low.png",
            "mode-autopilote.png",
            "mode-lucide.png"
        ])
    }
}
