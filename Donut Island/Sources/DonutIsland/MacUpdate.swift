import AppKit
import CryptoKit
import Foundation

// Shared by the standalone macOS builds. Sync with Sync-MacUpdates.ps1.
enum MacUpdate {
    enum Product: String {
        case boost = "Donut Boost", convert = "Donut Convert", island = "Donut Island"

        var filename: String {
            switch self {
            case .boost: return "Donut-Boost-macOS.dmg"
            case .convert: return "Install-Donut-macOS.dmg"
            case .island: return "Donut-Island-macOS.pkg"
            }
        }
    }

    private struct Feed: Decodable {
        let version: String
        let sha256: String
    }

    private struct Package {
        let version: String
        let sha256: String
        let url: URL
    }

    private struct Failure: LocalizedError {
        let message: String
        var errorDescription: String? { message }
        init(_ message: String) { self.message = message }
    }

    private static let site = "https://user-cariv.github.io/Donut-Studio/"
    @MainActor private static var busy = false
    @MainActor private static var showResult = false
    @MainActor private static var progress: NSPanel?

    @MainActor private static func showProgress(_ title: String) {
        let window = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 340, height: 54),
                             styleMask: [.titled], backing: .buffered, defer: false)
        window.title = title
        let indicator = NSProgressIndicator(frame: NSRect(x: 20, y: 18, width: 300, height: 18))
        indicator.isIndeterminate = true
        window.contentView?.addSubview(indicator)
        indicator.startAnimation(nil)
        window.center()
        window.orderFrontRegardless()
        progress = window
    }

    @MainActor private static func hideProgress() {
        progress?.orderOut(nil)
        progress = nil
    }

    @MainActor static func check(_ product: Product, automatic: Bool = false) {
        let key = "lastSuccessfulMacUpdateCheck"
        if automatic, let last = UserDefaults.standard.object(forKey: key) as? Date,
           Date().timeIntervalSince(last) < 86400 { return }
        if busy {
            if !automatic { showResult = true }
            return
        }
        busy = true
        showResult = !automatic
        if !automatic { showProgress("Checking for updates…") }
        Task { @MainActor in
            defer { busy = false }
            do {
                guard let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
                      validVersion(current) else { throw Failure("Could not read the installed version.") }
                let package = try await latest(product)
                hideProgress()
                UserDefaults.standard.set(Date(), forKey: key)
                guard package.version.compare(current, options: .numeric) == .orderedDescending else {
                    if showResult { alert(product, "You’re up to date", "Installed version " + current) }
                    return
                }
                let action = product == .island ? "open the macOS installer" : "open the disk image"
                guard alert(product, product.rawValue + " " + package.version + " is available",
                            "You have " + current + ". Download the update and " + action + "?",
                            confirm: "Download and Open") else { return }
                showResult = true
                showProgress("Downloading and verifying " + product.rawValue + "…")
                let file = try await download(package, product)
                hideProgress()
                guard NSWorkspace.shared.open(file) else {
                    NSWorkspace.shared.activateFileViewerSelecting([file])
                    throw Failure("Open the verified update in Finder to finish installing.")
                }
                let instructions = product == .island
                    ? "Quit Donut Island and follow the installer instructions."
                    : "Quit " + product.rawValue + " and drag the app into Applications to replace the old version."
                alert(product, "Update verified", instructions)
            } catch {
                hideProgress()
                if showResult { alert(product, "Update unavailable", error.localizedDescription) }
            }
        }
    }

    @MainActor @discardableResult
    private static func alert(_ product: Product, _ title: String, _ detail: String, confirm: String? = nil) -> Bool {
        let panel = NSAlert()
        panel.window.title = product.rawValue
        panel.messageText = title
        panel.informativeText = detail
        panel.addButton(withTitle: confirm ?? "OK")
        if confirm != nil { panel.addButton(withTitle: "Later").keyEquivalent = "\u{1b}" }
        NSApp.activate(ignoringOtherApps: true)
        return panel.runModal() == .alertFirstButtonReturn
    }

    private static func validVersion(_ value: String) -> Bool {
        value.range(of: #"^[0-9]+\.[0-9]+\.[0-9]+$"#, options: .regularExpression) != nil
    }

    private static func fetch<T: Decodable>(_ address: String) async throws -> T {
        guard let url = URL(string: address) else { throw Failure("Invalid release address.") }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue("Donut-Mac-Updater", forHTTPHeaderField: "User-Agent")
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == url else {
            throw Failure("Could not reach the update service. Try again later.")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private static func latest(_ product: Product) async throws -> Package {
        let invalid = Failure("No verified release was found for " + product.rawValue + ".")
        let channel: String
        switch product {
        case .boost: channel = "boost"
        case .convert: channel = "convert"
        case .island: channel = "island"
        }
        let feed: Feed = try await fetch(site + channel + "-macos.json")
        guard validVersion(feed.version), feed.sha256.count == 64,
              feed.sha256.allSatisfy({ $0.isHexDigit }),
              let url = URL(string: site + product.filename + "?v=" + feed.sha256) else { throw invalid }
        return Package(version: feed.version, sha256: feed.sha256, url: url)
    }

    private static func download(_ package: Package, _ product: Product) async throws -> URL {
        let (file, response) = try await URLSession.shared.download(from: package.url)
        let fm = FileManager.default
        defer { try? fm.removeItem(at: file) }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.url == package.url else {
            throw Failure("Could not download the installer.")
        }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var hash = SHA256()
        while let bytes = try handle.read(upToCount: 262144), !bytes.isEmpty { hash.update(data: bytes) }
        let actual = hash.finalize().map { String(format: "%02x", $0) }.joined()
        guard actual == package.sha256.lowercased() else { throw Failure("The download failed verification. Please retry.") }
        let cache = try fm.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let folder = cache.appendingPathComponent(product.rawValue + "/Updates/" + actual, isDirectory: true)
        try fm.createDirectory(at: folder, withIntermediateDirectories: true)
        let destination = folder.appendingPathComponent(product.filename)
        if fm.fileExists(atPath: destination.path) { try fm.removeItem(at: destination) }
        try fm.moveItem(at: file, to: destination)
        return destination
    }
}
