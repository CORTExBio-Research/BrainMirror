// A small file server inside the app, so it needs nothing else installed. It only answers this Mac.
import CryptoKit
import Foundation
import Network

final class LocalServer {
    private let mounts: [(String, URL)], brains: URL, support: URL, csp: String
    private let queue = DispatchQueue(label: "server", attributes: .concurrent), modelLock = NSLock()
    private var listener: NWListener?
    private let types = ["html": "text/html; charset=utf-8", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "json": "application/json", "wasm": "application/wasm", "png": "image/png"]

    // Google's face model: fetched once, the first time the camera is used, and only accepted if it is the exact file BrainMirror was tested with.
    private let modelPath = "/models/face_landmarker.task", modelSum = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"
    private let modelURL = URL(string: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task")!

    init(mounts: [(String, URL)], support: URL) {
        self.support = support; brains = support.appendingPathComponent("brains"); self.mounts = [("/brains/", brains)] + mounts
        csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' blob: data:"
    }

    func start(port: UInt16, done: @escaping (Error?) -> Void) {
        let p = NWParameters.tcp; p.allowLocalEndpointReuse = true
        p.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!)
        do { listener = try NWListener(using: p) } catch { return done(error) }
        var told = false
        listener!.stateUpdateHandler = { s in
            switch s {
            case .ready: if !told { told = true; DispatchQueue.main.async { done(nil) } }
            case .failed(let e), .waiting(let e): if !told { told = true; DispatchQueue.main.async { done(e) } }
            default: break
            }
        }
        listener!.newConnectionHandler = { [weak self] c in guard let self else { return }; c.start(queue: self.queue); self.read(c, Data()) }
        listener!.start(queue: queue)
    }

    private func read(_ c: NWConnection, _ had: Data) {
        c.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] d, _, end, err in
            guard let self, err == nil else { return c.cancel() }
            var all = had; if let d { all.append(d) }
            if let r = all.range(of: Data("\r\n\r\n".utf8)) { self.answer(c, String(decoding: all[..<r.lowerBound], as: UTF8.self), rest: Data(all[r.upperBound...])) }
            else if end || all.count > 32768 { c.cancel() } else { self.read(c, all) }
        }
    }

    private func send(_ c: NWConnection, _ code: String, _ type: String, _ body: Data, head: Bool = false, store: Bool = true, rest: Data = Data()) {
        let h = "HTTP/1.1 \(code)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nContent-Security-Policy: \(csp)\r\nX-Content-Type-Options: nosniff\r\nCache-Control: \(store ? "no-cache" : "no-store")\r\n\r\n"
        c.send(content: Data(h.utf8), completion: .contentProcessed { _ in })
        if head || body.isEmpty { return read(c, rest) }
        c.send(content: body, completion: .contentProcessed { [weak self] e in if e == nil { self?.read(c, rest) } else { c.cancel() } })
    }

    private func answer(_ c: NWConnection, _ text: String, rest: Data) {
        let lines = text.components(separatedBy: "\r\n"), first = lines[0].split(separator: " ")
        guard first.count == 3, first[0] == "GET" || first[0] == "HEAD" else { return send(c, "405 Method Not Allowed", "text/plain", Data(), rest: rest) }
        let host = lines.dropFirst().first { $0.lowercased().hasPrefix("host:") }?.dropFirst(5).trimmingCharacters(in: .whitespaces) ?? ""
        let name = host.split(separator: ":").first.map(String.init) ?? ""
        guard name == "localhost" || name == "127.0.0.1" else { return send(c, "403 Forbidden", "text/plain", Data("Local use only".utf8), rest: rest) } // stops other websites reaching in under their own name
        let head = first[0] == "HEAD"
        guard var path = String(first[1].split(separator: "?", omittingEmptySubsequences: false)[0]).removingPercentEncoding, path.hasPrefix("/"), !path.contains("\0") else { return send(c, "400 Bad Request", "text/plain", Data(), rest: rest) }
        if path == "/" { path = "/index.html" }
        if path == "/brains.json" { return send(c, "200 OK", types["json"]!, listBrains(), head: head, store: false, rest: rest) }
        let (prefix, dir) = mounts.first { path.hasPrefix($0.0) }!
        let base = dir.resolvingSymlinksInPath().standardizedFileURL.path + "/"
        var file = dir.appendingPathComponent(String(path.dropFirst(prefix.count))).resolvingSymlinksInPath().standardizedFileURL
        if path == modelPath, !FileManager.default.fileExists(atPath: file.path) {
            guard let m = model() else { return send(c, "502 Bad Gateway", "text/plain", Data("The face model could not be downloaded".utf8), store: false, rest: rest) }
            file = m
        } else if !file.path.hasPrefix(base) { return send(c, "404 Not Found", "text/plain", Data("Not found".utf8), rest: rest) }
        var isDir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: file.path, isDirectory: &isDir), !isDir.boolValue, let body = try? Data(contentsOf: file, options: .mappedIfSafe) else { return send(c, "404 Not Found", "text/plain", Data("Not found".utf8), rest: rest) }
        send(c, "200 OK", types[file.pathExtension] ?? "application/octet-stream", body, head: head, store: prefix != "/brains/", rest: rest)
    }

    private func model() -> URL? {
        modelLock.lock(); defer { modelLock.unlock() }
        let file = support.appendingPathComponent("face_landmarker.task")
        let good = { (d: Data) in SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined() == self.modelSum }
        if let d = try? Data(contentsOf: file), good(d) { return file }
        let wait = DispatchSemaphore(value: 0); var got: Data?
        var r = URLRequest(url: modelURL); r.timeoutInterval = 30
        let s = URLSession(configuration: .ephemeral)
        s.dataTask(with: r) { d, a, _ in if (a as? HTTPURLResponse)?.statusCode == 200 { got = d }; wait.signal() }.resume(); wait.wait(); s.finishTasksAndInvalidate()
        guard let d = got, good(d) else { return nil }
        try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
        return (try? d.write(to: file, options: .atomic)) == nil ? nil : file
    }

    private func listBrains() -> Data {
        let ids = ((try? FileManager.default.contentsOfDirectory(atPath: brains.path)) ?? []).filter { $0.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil }
        let list = ids.compactMap { id -> [String: String]? in
            guard let d = try? Data(contentsOf: brains.appendingPathComponent("\(id)/meta.json")), let m = try? JSONSerialization.jsonObject(with: d) as? [String: Any], let p = m["person"] as? [String: Any], let n = p["name"] as? String else { return nil }
            return ["id": id, "name": n]
        }.sorted { $0["name"]!.localizedCompare($1["name"]!) == .orderedAscending }
        return (try? JSONSerialization.data(withJSONObject: list)) ?? Data("[]".utf8)
    }
}
