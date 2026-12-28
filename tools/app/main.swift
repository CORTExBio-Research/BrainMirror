// BrainMirror's Mac window. A released app carries the page inside it; one built with `npm run app` reads it from the project folder, so edits show after View > Reload.
import Cocoa
import WebKit

let info = Bundle.main.infoDictionary ?? [:]
let fm = FileManager.default
let env = ProcessInfo.processInfo.environment // BM_PORT, BM_SUPPORT and BM_UPDATE are for tests
let port = Int(env["BM_PORT"] ?? "") ?? 5188 // its own port, so it never collides with start.command (5178); fixed, because saved settings belong to the address

let support = env["BM_SUPPORT"].map { URL(fileURLWithPath: $0) } ?? fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("BrainMirror")

func mounts() -> [(String, URL)]? {
    let inside = Bundle.main.resourceURL!.appendingPathComponent("site")
    if fm.fileExists(atPath: inside.appendingPathComponent("index.html").path) { return [("/", inside)] }
    let beside = Bundle.main.bundleURL.deletingLastPathComponent(), built = URL(fileURLWithPath: info["BMFolder"] as? String ?? "/nonexistent")
    guard let d = [beside, built].first(where: { fm.fileExists(atPath: $0.appendingPathComponent("public/index.html").path) }), fm.fileExists(atPath: d.appendingPathComponent("node_modules/three").path) else { return nil }
    return [("/vendor/three/", d.appendingPathComponent("node_modules/three")), ("/vendor/vision/", d.appendingPathComponent("node_modules/@mediapipe/tasks-vision")), ("/", d.appendingPathComponent("public"))]
}

final class App: NSObject, NSApplicationDelegate, NSMenuItemValidation, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate {
    var window: NSWindow!, web: WKWebView!, server: LocalServer?
    let base = "http://localhost:\(port)"
    let updater = Updater(installed: info["CFBundleShortVersionString"] as? String ?? "0", source: env["BM_UPDATE"].flatMap { URL(string: $0) } ?? Updater.api)

    func applicationDidFinishLaunching(_: Notification) {
        buildMenu()
        let conf = WKWebViewConfiguration()
        conf.mediaTypesRequiringUserActionForPlayback = []
        conf.applicationNameForUserAgent = "BrainMirrorApp/3.0"
        conf.preferences.isElementFullscreenEnabled = true
        web = WKWebView(frame: .zero, configuration: conf)
        web.uiDelegate = self; web.navigationDelegate = self; web.underPageBackgroundColor = NSColor(red: 0.039, green: 0.051, blue: 0.071, alpha: 1)
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 820), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "BrainMirror"; window.appearance = NSAppearance(named: .darkAqua); window.minSize = NSSize(width: 780, height: 520)
        window.backgroundColor = web.underPageBackgroundColor; window.contentView = web; window.collectionBehavior = .fullScreenPrimary
        window.center(); window.setFrameAutosaveName("main"); window.makeKeyAndOrderFront(nil); window.makeFirstResponder(web)
        NSApp.activate(ignoringOtherApps: true)
        ready { if $0 { self.load() } else { self.startServer() } }
        updater.check(asked: false, in: window) // does nothing unless automatic checks are on and one is due
    }

    // Is BrainMirror (and not some other program) answering on our port?
    func ready(_ done: @escaping (Bool) -> Void) {
        var r = URLRequest(url: URL(string: base)!); r.timeoutInterval = 1; r.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with: r) { d, _, _ in
            let ok = d.flatMap { String(data: $0, encoding: .utf8) }?.contains("<title>BrainMirror") ?? false
            DispatchQueue.main.async { done(ok) }
        }.resume()
    }

    func startServer() {
        guard let m = mounts() else { return fail("BrainMirror's files were not found.", "This copy was built to run from its project folder. Keep it there, run npm install, and open it again.") }
        let v = LocalServer(mounts: m, support: support); server = v
        v.start(port: UInt16(port)) { e in
            if e == nil { self.load() } else { self.fail("BrainMirror could not start.", "Another program is using port \(port) on this Mac. Close it, or restart the Mac, and try again.") }
        }
    }

    // "--page /?still=/test/astronaut.png" opens the test photo instead of the camera.
    func load() {
        let a = CommandLine.arguments, i = a.firstIndex(of: "--page")
        let page = i.flatMap { $0 + 1 < a.count ? a[$0 + 1] : nil } ?? "/"
        web.load(URLRequest(url: URL(string: base + page) ?? URL(string: base)!))
    }

    func fail(_ title: String, _ detail: String) {
        let a = NSAlert(); a.messageText = title; a.informativeText = detail; a.addButton(withTitle: "Quit"); a.runModal(); NSApp.terminate(nil)
    }

    // macOS asks about the camera itself; only our own page may use it, and never the microphone.
    func webView(_: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame _: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == "localhost" && origin.port == port && type == .camera ? .grant : .deny)
    }
    func webView(_: WKWebView, decidePolicyFor n: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if n.shouldPerformDownload { return decisionHandler(.download) }
        // "Read more" links open in the normal browser, and only when someone clicks one.
        if n.navigationType == .linkActivated, let u = n.request.url, u.scheme == "https", ["doi.org", "www.ncbi.nlm.nih.gov"].contains(u.host ?? "") || (u.host == "github.com" && u.path.hasPrefix("/CORTExBio-Research/BrainMirror/")) { NSWorkspace.shared.open(u); return decisionHandler(.cancel) }
        decisionHandler(n.request.url?.host == "localhost" ? .allow : .cancel)
    }
    // Saved pictures and videos: ask where to put them.
    func webView(_: WKWebView, navigationAction _: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func download(_: WKDownload, decideDestinationUsing _: URLResponse, suggestedFilename name: String, completionHandler done: @escaping (URL?) -> Void) {
        let p = NSSavePanel(); p.nameFieldStringValue = name; p.canCreateDirectories = true
        p.beginSheetModal(for: window) { r in
            guard r == .OK, let u = p.url else { return done(nil) }
            try? fm.removeItem(at: u) // the save panel has already asked about replacing it
            done(u)
        }
    }
    func download(_: WKDownload, didFailWithError e: Error, resumeData _: Data?) {
        if (e as NSError).code == NSURLErrorCancelled { return }
        let a = NSAlert(); a.messageText = "The file could not be saved."; a.informativeText = e.localizedDescription; a.beginSheetModal(for: window)
    }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

    func applicationShouldTerminateAfterLastWindowClosed(_: NSApplication) -> Bool { true }

    @objc func reload() { web.reload() }
    @objc func checkUpdates() { updater.check(asked: true, in: window) }
    @objc func toggleAutomatic() { updater.automatic.toggle(); updater.check(asked: false, in: window) }
    func validateMenuItem(_ i: NSMenuItem) -> Bool { if i.action == #selector(toggleAutomatic) { i.state = updater.automatic ? .on : .off }; return true }

    func buildMenu() {
        let bar = NSMenu()
        func menu(_ t: String, _ items: [(String, Selector?, String)]) -> NSMenu {
            let m = NSMenu(title: t); let i = NSMenuItem(); i.submenu = m; bar.addItem(i)
            for (n, s, k) in items { m.addItem(n == "-" ? .separator() : NSMenuItem(title: n, action: s, keyEquivalent: k)) }
            return m
        }
        _ = menu("BrainMirror", [("About BrainMirror", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("Check for Updates…", #selector(checkUpdates), ""), ("Check for Updates Automatically", #selector(toggleAutomatic), ""), ("-", nil, ""), ("Hide BrainMirror", #selector(NSApplication.hide(_:)), "h"), ("-", nil, ""), ("Quit BrainMirror", #selector(NSApplication.terminate(_:)), "q")])
        _ = menu("Edit", [("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
        let v = menu("View", [("Reload", #selector(reload), "r"), ("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")])
        v.items[1].keyEquivalentModifierMask = [.command, .control]
        NSApp.windowsMenu = menu("Window", [("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), ("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(.regular); app.delegate = delegate; app.run()
