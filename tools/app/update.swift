// "Check for Updates…": asks GitHub for the newest release's version number and offers to open its download page. It never downloads or installs anything.
import Cocoa

enum Update: Equatable { case newer(String, String), current, failed(String) } // newer: version, what's new

// 4.10.0 is newer than 4.9.2; anything that is not plain numbers is not a version.
func versionParts(_ s: String) -> [Int]? {
    let t = s.hasPrefix("v") ? String(s.dropFirst()) : s, p = t.split(separator: ".", omittingEmptySubsequences: false)
    let n = p.compactMap { $0.allSatisfy { ("0"..."9").contains($0) } ? Int($0) : nil }
    return (1...4).contains(p.count) && n.count == p.count ? n : nil
}
func isNewer(_ a: [Int], than b: [Int]) -> Bool {
    for i in 0..<max(a.count, b.count) { let x = i < a.count ? a[i] : 0, y = i < b.count ? b[i] : 0; if x != y { return x > y } }
    return false
}

// The "New in …" part of the release notes as plain text, short enough for a dialog.
func whatsNew(_ body: String) -> String {
    var lines: [String] = [], on = false
    for l in body.components(separatedBy: .newlines) {
        if l.hasPrefix("#") { if on { break }; on = l.drop { $0 == "#" || $0 == " " }.lowercased().hasPrefix("new"); continue }
        if on { lines.append(l) }
    }
    var t = lines.joined(separator: "\n").replacingOccurrences(of: "\\[([^\\]]*)\\]\\([^)]*\\)", with: "$1", options: .regularExpression)
    t = t.replacingOccurrences(of: "**", with: "").replacingOccurrences(of: "`", with: "").replacingOccurrences(of: "(?m)^[-*] ", with: "• ", options: .regularExpression).trimmingCharacters(in: .whitespacesAndNewlines)
    return t.count > 600 ? t.prefix(600).trimmingCharacters(in: .whitespacesAndNewlines) + "…" : t
}

func readRelease(_ data: Data?, status: Int?, installed: String) -> Update {
    guard let status = status else { return .failed("BrainMirror could not reach GitHub. Check your internet connection and try again.") }
    if status == 403 || status == 429 { return .failed("GitHub is limiting requests from your network. Try again in an hour.") }
    guard status == 200, let data = data, data.count < 1_000_000, let r = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
          let tag = r["tag_name"] as? String, let new = versionParts(tag), let old = versionParts(installed) else { return .failed("GitHub’s reply could not be read. Try again later.") }
    let files = (r["assets"] as? [[String: Any]] ?? []).compactMap { $0["name"] as? String }
    guard isNewer(new, than: old), r["draft"] as? Bool != true, r["prerelease"] as? Bool != true, files.contains(where: { $0.hasSuffix("-mac.zip") }) else { return .current } // nothing newer for a Mac
    return .newer(new.map(String.init).joined(separator: "."), whatsNew(r["body"] as? String ?? ""))
}

final class Updater {
    static let page = URL(string: "https://github.com/CORTExBio-Research/BrainMirror/releases/latest")! // the only address it opens
    static let api = URL(string: "https://api.github.com/repos/CORTExBio-Research/BrainMirror/releases/latest")!
    let installed: String, source: URL, store: UserDefaults, open: (URL) -> Void
    private var busy = false
    init(installed: String, source: URL = Updater.api, store: UserDefaults = .standard, open: @escaping (URL) -> Void = { NSWorkspace.shared.open($0) }) {
        self.installed = installed; self.source = source; self.store = store; self.open = open
    }

    var automatic: Bool { get { store.bool(forKey: "updateAuto") } set { store.set(newValue, forKey: "updateAuto") } } // off until someone turns it on
    func due(_ now: Date = Date()) -> Bool {
        guard automatic else { return false }; guard let last = store.object(forKey: "updateLast") as? Date else { return true }
        return abs(now.timeIntervalSince(last)) >= 86400 // abs: a clock set back must not stop the checks
    }

    func fetch(_ done: @escaping (Update) -> Void) {
        var r = URLRequest(url: source); r.timeoutInterval = 12; r.cachePolicy = .reloadIgnoringLocalCacheData
        r.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept"); r.setValue("BrainMirror", forHTTPHeaderField: "User-Agent")
        let session = URLSession(configuration: .ephemeral) // no cookies, nothing kept
        session.dataTask(with: r) { d, a, _ in
            let u = readRelease(d, status: (a as? HTTPURLResponse)?.statusCode, installed: self.installed)
            DispatchQueue.main.async { done(u) }
        }.resume(); session.finishTasksAndInvalidate()
    }

    // asked: someone chose the menu item, so always answer. Otherwise speak up only about a new version they have not skipped.
    func check(asked: Bool, in window: NSWindow?) {
        if busy || (!asked && !due()) { return }
        busy = true; store.set(Date(), forKey: "updateLast")
        fetch { u in
            self.busy = false
            if !asked { guard case .newer(let v, _) = u, v != self.store.string(forKey: "updateSkip"), window?.attachedSheet == nil else { return } }
            let a = self.alert(for: u, asked: asked), end = { (r: NSApplication.ModalResponse) in self.answer(r, to: u, alert: a) }
            if let w = window, w.isVisible, w.attachedSheet == nil { a.beginSheetModal(for: w, completionHandler: end) } else { end(a.runModal()) }
        }
    }

    func alert(for u: Update, asked: Bool) -> NSAlert {
        let a = NSAlert()
        switch u {
        case .newer(let v, let notes):
            a.messageText = "BrainMirror \(v) is available"
            a.informativeText = "You have \(installed)." + (notes.isEmpty ? "" : "\n\n\(notes)") + "\n\nDownload opens the release page in your browser. Quit BrainMirror, then replace the old app in your Applications folder with the new one."
            a.addButton(withTitle: "Download"); a.addButton(withTitle: "Later"); if !asked { a.addButton(withTitle: "Skip This Version") }
        case .current: a.messageText = "BrainMirror is up to date"; a.informativeText = "\(installed) is the newest version."; a.addButton(withTitle: "OK")
        case .failed(let why): a.messageText = "Could not check for updates"; a.informativeText = why; a.addButton(withTitle: "OK")
        }
        a.showsSuppressionButton = true; a.suppressionButton?.title = "Check automatically, at most once a day"; a.suppressionButton?.state = automatic ? .on : .off
        return a
    }

    func answer(_ r: NSApplication.ModalResponse, to u: Update, alert a: NSAlert) {
        automatic = a.suppressionButton?.state == .on
        guard case .newer(let v, _) = u else { return }
        if r == .alertFirstButtonReturn { open(Updater.page) } else if r == .alertThirdButtonReturn { store.set(v, forKey: "updateSkip") }
    }
}
