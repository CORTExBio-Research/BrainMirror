// Tests for tools/app/update.swift; test/update.test.mjs compiles and runs them on a Mac. With a folder as argument, also saves pictures of the dialogs.
import Cocoa
var bad = 0
func check(_ ok: Bool, _ what: String) { if !ok { bad += 1; print("FAILED: \(what)") } }
func reply(_ tag: String, body: String = "", file: String? = "BrainMirror-9-mac.zip", extra: [String: Any] = [:]) -> Data {
    try! JSONSerialization.data(withJSONObject: (["tag_name": tag, "body": body, "assets": file.map { [["name": $0]] } ?? []] as [String: Any]).merging(extra) { $1 })
}
func read(_ d: Data?, _ status: Int? = 200, have: String = "4.1.0") -> Update { readRelease(d, status: status, installed: have) }
func isFailed(_ u: Update) -> Bool { if case .failed = u { return true }; return false }

check(read(reply("v4.2.0")) == .newer("4.2.0", ""), "newer"); check(read(reply("4.1.1")) == .newer("4.1.1", ""), "tag without v")
check(read(reply("v4.10.0"), have: "4.9.2") == .newer("4.10.0", ""), "10 is more than 9"); check(read(reply("v4.1.0")) == .current, "same"); check(read(reply("v4.1")) == .current, "4.1 is 4.1.0"); check(read(reply("v4.0.9")) == .current, "older")
check(read(reply("v5.0.0", file: nil)) == .current, "no Mac file yet"); check(read(reply("v5.0.0", extra: ["prerelease": true])) == .current, "prerelease"); check(read(reply("v5.0.0", extra: ["draft": true])) == .current, "draft")
for t in ["", "v", "latest", "v5.0.0-beta", "v5..1", "-5.0", "v99999999999999999999.0", "https://example.com"] { check(isFailed(read(reply(t))), "odd tag \(t)") }
check(isFailed(read(nil, nil)), "offline"); check(isFailed(read(Data("<html>".utf8))), "not JSON"); check(isFailed(read(Data("[]".utf8))), "wrong shape"); for s in [403, 404, 429, 500] { check(isFailed(read(reply("v9.0.0"), s)), "status \(s)") }
let notes = "Intro\n\n## New in 9\n- **One:** a [link](https://example.com) and `code`\n- Two\n\n## Get it\nsecret"
check(whatsNew(notes) == "• One: a link and code\n• Two", "notes: \(whatsNew(notes))"); check(whatsNew("no headings") == "", "no notes"); check(whatsNew("## New\n" + String(repeating: "x", count: 5000)).count <= 601, "long notes")

let suite = "brainmirror-test-\(ProcessInfo.processInfo.processIdentifier)", store = UserDefaults(suiteName: suite)!; defer { store.removePersistentDomain(forName: suite) }
var opened: [URL] = []
let u = Updater(installed: "4.1.0", store: store, open: { opened.append($0) }), now = Date(), new = Update.newer("4.2.0", whatsNew(notes))
check(!u.automatic && !u.due(), "automatic checks start off"); u.automatic = true; check(u.due(), "first check is due")
store.set(now, forKey: "updateLast"); check(!u.due(now.addingTimeInterval(3600)), "not twice a day"); check(u.due(now.addingTimeInterval(90000)), "due the next day"); check(u.due(now.addingTimeInterval(-900000)), "clock set back")
_ = NSApplication.shared
let asked = u.alert(for: new, asked: true), auto = u.alert(for: new, asked: false); check(asked.buttons.map(\.title) == ["Download", "Later"], "buttons"); check(auto.buttons.count == 3, "skip button")
u.answer(.alertSecondButtonReturn, to: new, alert: asked); check(opened.isEmpty && u.automatic, "Later does nothing"); u.answer(.alertFirstButtonReturn, to: new, alert: asked); check(opened == [Updater.page], "Download opens the release page")
u.answer(.alertThirdButtonReturn, to: new, alert: auto); check(store.string(forKey: "updateSkip") == "4.2.0" && opened.count == 1, "Skip")
auto.suppressionButton?.state = .off; u.answer(.alertSecondButtonReturn, to: new, alert: auto); check(!u.automatic, "checkbox turns automatic checks off")
check(Updater.page.host == "github.com" && Updater.api.host == "api.github.com", "addresses")

if CommandLine.arguments.count > 1 {
    let long = Update.newer("4.2.0", "• Brodmann areas: a numbered map of 39 areas. Click one, or search \"BA 44\", to see its 3D shape and fibers.\n• Larger structures: 18, such as the dlPFC.\n• Quiz: a new topic.")
    for (n, a) in [("newer", u.alert(for: long, asked: false)), ("current", u.alert(for: .current, asked: true)), ("offline", u.alert(for: read(nil, nil), asked: true))] {
        a.window.appearance = NSAppearance(named: .darkAqua); a.layout(); let v = a.window.contentView!, b = v.bitmapImageRepForCachingDisplay(in: v.bounds)!; v.cacheDisplay(in: v.bounds, to: b)
        try! b.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("\(n).png"))
    }
}
print(bad == 0 ? "ok" : "\(bad) failed"); store.removePersistentDomain(forName: suite); exit(bad == 0 ? 0 : 1)
