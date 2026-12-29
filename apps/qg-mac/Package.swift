// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "QG",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .library(name: "QGCore", targets: ["QGCore"]),
        .library(name: "QGUI", targets: ["QGUI"]),
        .executable(name: "QG", targets: ["QG"]),
        .executable(name: "QGSnapshots", targets: ["QGSnapshots"])
    ],
    targets: [
        .target(
            name: "QGCore",
            path: "Sources/QGCore"
        ),
        .target(
            name: "QGUI",
            dependencies: ["QGCore"],
            path: "Sources/QGUI"
        ),
        .executableTarget(
            name: "QG",
            dependencies: ["QGCore", "QGUI"],
            path: "Sources/QG"
        ),
        .executableTarget(
            name: "QGSnapshots",
            dependencies: ["QGCore", "QGUI"],
            path: "Sources/QGSnapshots"
        ),
        .testTarget(
            name: "QGCoreTests",
            dependencies: ["QGCore"],
            path: "Tests/QGCoreTests"
        ),
        .testTarget(
            name: "QGUITests",
            dependencies: ["QGCore", "QGUI"],
            path: "Tests/QGUITests"
        )
    ]
)
