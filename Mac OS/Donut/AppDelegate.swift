import AppKit
import ApplicationServices

@main
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private var radialWindowManager: RadialWindowManager?
    private var statusItem: NSStatusItem?
    private var accessibilityMenuItem: NSMenuItem?
    private var accountMenuItem: NSMenuItem?

    func applicationDidFinishLaunching(_ notification: Notification) {
        MacUpdate.check(.convert, automatic: true)
        _ = DonutAccountStore.shared(product: "convert")
        NSApp.setActivationPolicy(.accessory)
        requestAccessibilityPermission()
        installStatusItem()

        radialWindowManager = RadialWindowManager()
        radialWindowManager?.startMonitoring()
    }

    func applicationWillTerminate(_ notification: Notification) {
        radialWindowManager?.stopMonitoring()
    }

    private func requestAccessibilityPermission() {
        let options = [
            kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true
        ] as CFDictionary

        if !AXIsProcessTrustedWithOptions(options) {
            NSLog(
                "Enable Accessibility access in System Settings > Privacy & Security > Accessibility."
            )
        }
    }

    private func installStatusItem() {
        let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        let logo = NSImage(named: "DonutLogo")
        logo?.isTemplate = false
        logo?.size = NSSize(width: 18, height: 18)
        item.button?.image = logo
        item.button?.imageScaling = .scaleProportionallyDown
        item.button?.imagePosition = .imageOnly
        item.button?.toolTip = "Donut"

        let menu = NSMenu()
        let status = NSMenuItem(
            title: "Donut is running",
            action: nil,
            keyEquivalent: ""
        )
        status.isEnabled = false
        menu.addItem(status)
        menu.addItem(.separator())

        let accessibility = NSMenuItem(
            title: accessibilityMenuTitle,
            action: #selector(openAccessibilitySettings),
            keyEquivalent: ""
        )
        accessibility.target = self
        menu.addItem(accessibility)
        accessibilityMenuItem = accessibility

        let quit = NSMenuItem(
            title: "Quit Donut",
            action: #selector(terminate),
            keyEquivalent: "q"
        )
        quit.target = self
        let account = NSMenuItem(title: "Sign In / Create Account…", action: #selector(openAccount), keyEquivalent: "")
        account.target = self
        accountMenuItem = account
        let usage = NSMenuItem(title: "Usage Statistics", action: #selector(configureUsage), keyEquivalent: "")
        usage.target = self
        let updates = NSMenuItem(title: "Check for Updates…", action: #selector(checkForUpdates), keyEquivalent: "")
        updates.target = self
        menu.delegate = self
        menu.addItem(account)
        menu.addItem(updates)
        menu.addItem(usage)
        menu.addItem(quit)

        item.menu = menu
        statusItem = item
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        accountMenuItem?.title = DonutAccountStore.currentMenuLabel()
    }

    @objc private func openAccount() { Task { @MainActor in DonutAccountStore.shared(product: "convert").presentWindow() } }
    @MainActor @objc private func checkForUpdates() { MacUpdate.check(.convert) }
    @MainActor @objc private func configureUsage() { DonutUsage.configure() }

    private var accessibilityMenuTitle: String {
        AXIsProcessTrusted()
            ? "Accessibility: Enabled"
            : "Accessibility: Required"
    }

    @objc private func openAccessibilitySettings() {
        accessibilityMenuItem?.title = accessibilityMenuTitle
        guard let url = URL(
            string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
        ) else {
            return
        }
        NSWorkspace.shared.open(url)
    }

    @objc private func terminate() {
        NSApp.terminate(nil)
    }
}
