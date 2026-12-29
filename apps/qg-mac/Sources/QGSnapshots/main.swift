import AppKit
import Foundation
import SwiftUI
import QGCore
import QGUI

@main
enum QGSnapshots {
    static func main() {
        let args = CommandLine.arguments
        let output = URL(fileURLWithPath: args.count > 1 ? args[1] : "Snapshots", isDirectory: true)
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)

        do {
            try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
            if Thread.isMainThread {
                try renderAll(into: output)
            } else {
                try DispatchQueue.main.sync {
                    try renderAll(into: output)
                }
            }
            print("Wrote snapshots to \(output.path)")
        } catch {
            fputs("Snapshot error: \(error)\n", stderr)
            exit(1)
        }
    }

    static func renderAll(into directory: URL) throws {
        let now = ISO8601DateFormatter().date(from: "2026-06-15T10:00:00Z") ?? Date()
        for item in SnapshotScenes.files {
            let view = HUDView(
                snapshot: SnapshotScenes.snapshot(for: item.scene, now: now),
                now: now,
                statusLine: "Démo",
                showChrome: false
            )
            .frame(width: 300)
            let renderer = ImageRenderer(content: view)
            renderer.scale = 2
            guard let image = renderer.nsImage else {
                throw SnapshotError.renderFailed(item.name)
            }
            let url = directory.appendingPathComponent("\(item.name).png")
            try writePNG(image, to: url)
        }
    }

    static func writePNG(_ image: NSImage, to url: URL) throws {
        guard let tiff = image.tiffRepresentation,
              let rep = NSBitmapImageRep(data: tiff),
              let png = rep.representation(using: .png, properties: [:]) else {
            throw SnapshotError.pngFailed(url.lastPathComponent)
        }
        try png.write(to: url)
    }
}

enum SnapshotError: Error {
    case renderFailed(String)
    case pngFailed(String)
}
