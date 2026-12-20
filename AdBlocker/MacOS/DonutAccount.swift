import AppKit
import Foundation
import SwiftUI

struct DonutAccountData: Codable, Equatable, Sendable {
    var accessToken: String
    var refreshToken: String
    var email: String
    var fullName: String
    var expiresAt: Date

    var displayName: String {
        let trimmed = fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty { return trimmed }
        if let at = email.firstIndex(of: "@") { return String(email[..<at]) }
        return email
    }

    var shortLabel: String {
        let name = displayName.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.isEmpty { return "Sign in" }
        let first = name.split(separator: " ").first.map(String.init) ?? name
        return first.count > 14 ? String(first.prefix(13)) + "…" : first
    }
}

private struct DonutAccountError: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}

@MainActor
final class DonutAccountStore: ObservableObject {
    private static let supabaseURL = URL(string: "https://qigzqfntaokxnsfcejiy.supabase.co")!
    private static let anonKey = "sb_publishable_e4pO853gqnhrfzYp19XCNQ_h6DLr3a0"
    private static let redirectURL = "https://user-cariv.github.io/Donut-Studio/"
    private static var stores: [String: DonutAccountStore] = [:]

    static func shared(product: String) -> DonutAccountStore {
        if let existing = stores[product] { return existing }
        let store = DonutAccountStore(product: product)
        stores[product] = store
        return store
    }

    @Published private(set) var session: DonutAccountData?

    let product: String
    private let version: String
    private var lastActivityPing: Date = .distantPast
    private var lastFileModDate: Date?
    private var accountWindow: NSWindow?

    var isSignedIn: Bool {
        guard let session else { return false }
        return !session.accessToken.isEmpty
    }

    var displayName: String { session?.displayName ?? "" }
    var email: String { session?.email ?? "" }
    var shortLabel: String { session?.shortLabel ?? "Sign in" }

    nonisolated static func currentMenuLabel() -> String {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let url = appSupport.appendingPathComponent("DonutStudio", isDirectory: true).appendingPathComponent("account-ad-blocker.json")
        guard let data = try? Data(contentsOf: url),
              let session = try? JSONDecoder().decode(DonutAccountData.self, from: data),
              !session.accessToken.isEmpty else {
            return "Sign In / Create Account…"
        }
        return "Account: " + session.shortLabel
    }

    private static var sessionFileURL: URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        return appSupport.appendingPathComponent("DonutStudio", isDirectory: true).appendingPathComponent("account-ad-blocker.json")
    }

    private init(product: String) {
        self.product = product
        self.version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0.0"
        reloadFromDisk()

        NotificationCenter.default.addObserver(forName: NSApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.reloadFromDisk()
                if self?.isSignedIn == true {
                    await self?.pingActivity(force: false)
                }
            }
        }

        if isSignedIn {
            Task { [weak self] in await self?.pingActivity(force: true) }
        }
    }

    func reloadFromDisk() {
        let url = Self.sessionFileURL
        guard FileManager.default.fileExists(atPath: url.path) else {
            if session != nil {
                session = nil
                lastFileModDate = nil
            }
            return
        }
        let attrs = try? FileManager.default.attributesOfItem(atPath: url.path)
        let modDate = attrs?[.modificationDate] as? Date
        if let modDate, modDate == lastFileModDate { return }
        guard let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(DonutAccountData.self, from: data) else { return }
        session = decoded
        lastFileModDate = modDate
    }

    private func saveToDisk(_ newSession: DonutAccountData?) {
        let url = Self.sessionFileURL
        if let newSession {
            try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            if let data = try? JSONEncoder().encode(newSession) {
                try? data.write(to: url, options: [.atomic])
                try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: url.path)
                let attrs = try? FileManager.default.attributesOfItem(atPath: url.path)
                lastFileModDate = attrs?[.modificationDate] as? Date
            }
            session = newSession
            lastActivityPing = .distantPast
        } else {
            try? FileManager.default.removeItem(at: url)
            session = nil
            lastFileModDate = nil
            lastActivityPing = .distantPast
        }
    }

    func signIn(email: String, password: String) async throws {
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanEmail.isEmpty, !password.isEmpty else {
            throw DonutAccountError("Enter your Donut Studio email and password.")
        }
        var comps = URLComponents(url: Self.supabaseURL.appendingPathComponent("auth/v1/token"), resolvingAgainstBaseURL: false)!
        comps.queryItems = [URLQueryItem(name: "grant_type", value: "password")]
        let payload = try JSONSerialization.data(withJSONObject: ["email": cleanEmail, "password": password])
        let (data, status) = try await postJSON(url: comps.url!, body: payload)
        guard (200..<300).contains(status), let parsed = Self.parseSession(data, fallbackEmail: cleanEmail) else {
            throw DonutAccountError(Self.extractError(data) ?? "Sign in failed. Check your email and password.")
        }
        saveToDisk(parsed)
        await pingActivity(force: true)
    }

    func signUp(fullName: String, email: String, password: String) async throws -> Bool {
        let cleanName = fullName.trimmingCharacters(in: .whitespacesAndNewlines)
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cleanName.isEmpty else { throw DonutAccountError("Enter your name.") }
        guard cleanEmail.contains("@") else { throw DonutAccountError("Enter a valid email address.") }
        guard password.count >= 6 else { throw DonutAccountError("Password must be at least 6 characters.") }

        var comps = URLComponents(url: Self.supabaseURL.appendingPathComponent("auth/v1/signup"), resolvingAgainstBaseURL: false)!
        comps.queryItems = [URLQueryItem(name: "redirect_to", value: Self.redirectURL)]
        let payload = try JSONSerialization.data(withJSONObject: [
            "email": cleanEmail,
            "password": password,
            "data": ["full_name": cleanName, "name": cleanName],
        ])
        let (data, status) = try await postJSON(url: comps.url!, body: payload)
        guard (200..<300).contains(status) else {
            throw DonutAccountError(Self.extractError(data) ?? "Could not create Donut Studio account.")
        }
        if let parsed = Self.parseSession(data, fallbackEmail: cleanEmail, fallbackName: cleanName) {
            saveToDisk(parsed)
            await pingActivity(force: true)
            return true
        }
        return false
    }

    func sendPasswordReset(email: String) async throws {
        let cleanEmail = email.trimmingCharacters(in: .whitespacesAndNewlines)
        guard cleanEmail.contains("@") else { throw DonutAccountError("Enter a valid Donut account email.") }
        let url = Self.supabaseURL.appendingPathComponent("auth/v1/recover")
        let payload = try JSONSerialization.data(withJSONObject: ["email": cleanEmail, "redirect_to": Self.redirectURL])
        let (data, status) = try await postJSON(url: url, body: payload)
        guard (200..<300).contains(status) else {
            throw DonutAccountError(Self.extractError(data) ?? "Could not send password reset email.")
        }
    }

    func signOut() async {
        let token = session?.accessToken
        saveToDisk(nil)
        if let token, !token.isEmpty {
            var components = URLComponents(url: Self.supabaseURL.appendingPathComponent("auth/v1/logout"), resolvingAgainstBaseURL: false)!
            components.queryItems = [URLQueryItem(name: "scope", value: "local")]
            guard let url = components.url else { return }
            var req = URLRequest(url: url, timeoutInterval: 8)
            req.httpMethod = "POST"
            req.setValue(Self.anonKey, forHTTPHeaderField: "apikey")
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            _ = try? await URLSession.shared.data(for: req)
        }
    }

    func pingActivity(force: Bool) async {
        guard var current = session, !current.accessToken.isEmpty else { return }
        if !force, Date().timeIntervalSince(lastActivityPing) < 300 { return }

        if Date() >= current.expiresAt.addingTimeInterval(-120), let refreshed = await refreshSession(current) {
            current = refreshed
        }

        let rpcURL = Self.supabaseURL.appendingPathComponent("rest/v1/rpc/record_user_app_activity")
        guard let body = try? JSONSerialization.data(withJSONObject: [
            "p_product": product,
            "p_platform": "macos",
            "p_kind": "active",
            "p_version": version,
        ]) else { return }

        var req = URLRequest(url: rpcURL, timeoutInterval: 10)
        req.httpMethod = "POST"
        req.setValue(Self.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(current.accessToken)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = body

        if let (_, resp) = try? await URLSession.shared.data(for: req),
           let http = resp as? HTTPURLResponse {
            if (200..<300).contains(http.statusCode) {
                lastActivityPing = Date()
            } else if http.statusCode == 401, let refreshed = await refreshSession(current) {
                req.setValue("Bearer \(refreshed.accessToken)", forHTTPHeaderField: "Authorization")
                if let (_, retryResp) = try? await URLSession.shared.data(for: req),
                   let retryHttp = retryResp as? HTTPURLResponse,
                   (200..<300).contains(retryHttp.statusCode) {
                    lastActivityPing = Date()
                }
            }
        }
    }

    private func refreshSession(_ existing: DonutAccountData) async -> DonutAccountData? {
        guard !existing.refreshToken.isEmpty,
              let body = try? JSONSerialization.data(withJSONObject: ["refresh_token": existing.refreshToken]) else { return nil }
        var comps = URLComponents(url: Self.supabaseURL.appendingPathComponent("auth/v1/token"), resolvingAgainstBaseURL: false)!
        comps.queryItems = [URLQueryItem(name: "grant_type", value: "refresh_token")]
        guard let (data, status) = try? await postJSON(url: comps.url!, body: body) else { return nil }
        guard session?.refreshToken == existing.refreshToken else { return nil }
        if status == 400 || status == 401 {
            saveToDisk(nil)
            return nil
        }
        guard (200..<300).contains(status),
              let updated = Self.parseSession(data, fallbackEmail: existing.email, fallbackName: existing.fullName) else { return nil }
        saveToDisk(updated)
        return updated
    }

    private func postJSON(url: URL, body: Data) async throws -> (Data, Int) {
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue(Self.anonKey, forHTTPHeaderField: "apikey")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = body
        let (data, resp) = try await URLSession.shared.data(for: req)
        return (data, (resp as? HTTPURLResponse)?.statusCode ?? 0)
    }

    private static func parseSession(_ data: Data, fallbackEmail: String, fallbackName: String = "") -> DonutAccountData? {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let access = obj["access_token"] as? String, !access.isEmpty else { return nil }
        let refresh = obj["refresh_token"] as? String ?? ""
        let expiresIn = (obj["expires_in"] as? NSNumber)?.doubleValue ?? 3600
        let user = obj["user"] as? [String: Any]
        let meta = user?["user_metadata"] as? [String: Any]
        let email = (user?["email"] as? String) ?? fallbackEmail
        let name = (meta?["full_name"] as? String) ?? (meta?["name"] as? String) ?? fallbackName
        return DonutAccountData(
            accessToken: access,
            refreshToken: refresh,
            email: email,
            fullName: name,
            expiresAt: Date().addingTimeInterval(expiresIn)
        )
    }

    private static func extractError(_ data: Data) -> String? {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return (obj["msg"] as? String) ?? (obj["error_description"] as? String) ?? (obj["message"] as? String)
    }

    func presentWindow() {
        reloadFromDisk()
        if let existing = accountWindow {
            existing.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
            return
        }
        let view = DonutAccountSheetView(store: self) { [weak self] in
            self?.accountWindow?.close()
            self?.accountWindow = nil
        }
        let host = NSHostingController(rootView: view)
        let window = NSWindow(contentViewController: host)
        window.title = "Donut Studio Account"
        window.styleMask = [.titled, .closable]
        window.isReleasedWhenClosed = false
        window.center()
        accountWindow = window
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
}

struct DonutAccountSheetView: View {
    @ObservedObject var store: DonutAccountStore
    var onClose: (() -> Void)? = nil
    @Environment(\.dismiss) private var dismiss

    @State private var creating = false
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var working = false
    @State private var note = ""

    private func closeSheet() {
        if let onClose { onClose() } else { dismiss() }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Image(systemName: "person.crop.circle.fill")
                    .font(.system(size: 28))
                    .foregroundStyle(Color.orange)
                VStack(alignment: .leading, spacing: 2) {
                    Text(store.isSignedIn ? "Donut Studio Account" : (creating ? "Create Donut Studio Account" : "Sign in to Donut Studio"))
                        .font(.headline)
                    Text(store.isSignedIn
                         ? "Signing out affects only this app."
                         : "Use the same email & password as Donut Studio website")
                        .font(.caption)
                        .foregroundStyle(Color.secondary)
                }
                Spacer()
                Button("Close") { closeSheet() }.keyboardShortcut(.cancelAction)
            }

            DonutRatingView()
            if store.isSignedIn {
                Divider()
                VStack(alignment: .leading, spacing: 4) {
                    Text(store.displayName).font(.title3).bold()
                    Text(store.email).font(.callout).foregroundStyle(Color.secondary).textSelection(.enabled)
                }
                .padding(.vertical, 6)

                HStack {
                    if let url = URL(string: "https://user-cariv.github.io/Donut-Studio/account-settings/") {
                        Link("Manage on Website ↗", destination: url)
                    }
                    Spacer()
                    if working { ProgressView().controlSize(.small) }
                    Button("Sign Out", role: .destructive) {
                        Task {
                            working = true
                            await store.signOut()
                            working = false
                        }
                    }
                    .disabled(working)
                }
            } else {
                Picker("", selection: $creating) {
                    Text("Sign In").tag(false)
                    Text("Create Account").tag(true)
                }
                .pickerStyle(.segmented)
                .disabled(working)

                if creating {
                    TextField("Full name", text: $name)
                        .textFieldStyle(.roundedBorder)
                }
                TextField("Email address", text: $email)
                    .textFieldStyle(.roundedBorder)
                SecureField("Password", text: $password)
                    .textFieldStyle(.roundedBorder)

                if !note.isEmpty {
                    Text(note)
                        .font(.caption)
                        .foregroundStyle(Color.orange)
                        .textSelection(.enabled)
                }

                HStack {
                    if !creating {
                        Button("Reset Password") { Task { await reset() } }
                            .disabled(working || email.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    Spacer()
                    if working { ProgressView().controlSize(.small) }
                    Button(creating ? "Create Account" : "Sign In") { Task { await submit() } }
                        .buttonStyle(.borderedProminent)
                        .disabled(working)
                        .keyboardShortcut(.defaultAction)
                }
            }
        }
        .disabled(working)
        .padding(20)
        .frame(width: 440)
    }

    private func submit() async {
        working = true
        note = ""
        defer { working = false }
        do {
            if creating {
                let immediate = try await store.signUp(fullName: name, email: email, password: password)
                if immediate {
                    closeSheet()
                } else {
                    creating = false
                    password = ""
                    note = "Account created! Check your email for confirmation from Donut Studio, then sign in."
                }
            } else {
                try await store.signIn(email: email, password: password)
                closeSheet()
            }
        } catch {
            note = error.localizedDescription
        }
    }

    private func reset() async {
        working = true
        note = ""
        defer { working = false }
        do {
            try await store.sendPasswordReset(email: email)
            note = "Password reset email sent to \(email.trimmingCharacters(in: .whitespaces))."
        } catch {
            note = error.localizedDescription
        }
    }
}

struct DonutRatingView: View {
    private struct Rating: Decodable {
        let average: Double
        let votes: Int
        let mine: Int
    }

    @AppStorage("donut-rating-id") private var voter = ""
    @State private var mine = 0
    @State private var busy = false
    @State private var summary = "Loading ratings…"

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Rate Donut · " + summary).font(.caption)
            HStack(spacing: 6) {
                ForEach(1...5, id: \.self) { value in
                    Button {
                        Task { await update(value) }
                    } label: {
                        Image(systemName: value <= mine ? "star.fill" : "star")
                            .foregroundColor(.orange).frame(width: 28, height: 26)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Rate Donut \(value) out of 5")
                }
            }.disabled(busy)
        }
        .task {
            while !Task.isCancelled {
                await update(nil)
                do { try await Task.sleep(nanoseconds: 30_000_000_000) }
                catch { break }
            }
        }
    }

    @MainActor private func update(_ stars: Int?) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        if voter.isEmpty { voter = UUID().uuidString }
        do {
            var request = URLRequest(url: URL(string: "https://qigzqfntaokxnsfcejiy.supabase.co/rest/v1/rpc/donut_rating")!)
            request.timeoutInterval = 10
            request.httpMethod = "POST"
            request.setValue("sb_publishable_e4pO853gqnhrfzYp19XCNQ_h6DLr3a0", forHTTPHeaderField: "apikey")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            var payload: [String: Any] = ["p_voter": voter]
            if let stars { payload["p_stars"] = stars }
            request.httpBody = try JSONSerialization.data(withJSONObject: payload)
            let (data, _) = try await URLSession.shared.data(for: request)
            let rating = try JSONDecoder().decode(Rating.self, from: data)
            mine = rating.mine
            summary = rating.votes == 0 ? "Be the first" :
                String(format: "%.1f/5 · %d %@", rating.average, rating.votes, rating.votes == 1 ? "rating" : "ratings")
        } catch {
            summary = stars == nil ? "Unavailable" : "Could not save. Try again."
        }
    }
}
