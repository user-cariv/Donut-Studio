// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "DonutBoost",
    platforms: [.macOS("27.0")],
    targets: [.executableTarget(name: "DonutBoost")],
    swiftLanguageModes: [.v5]
)
