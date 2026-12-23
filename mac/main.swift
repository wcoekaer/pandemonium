// The Mac app: a window for the console, with menus, notifications and a pinned certificate.
import AppKit
import CryptoKit
import UserNotifications
import WebKit

let store = UserDefaults.standard

func fingerprint(_ c: SecCertificate) -> String {
    SHA256.hash(data: SecCertificateCopyData(c) as Data).map { String(format: "%02X", $0) }.joined(separator: ":")
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UNUserNotificationCenterDelegate {
    var window: NSWindow!, web: WKWebView!, note: NSTextField!, retry: Timer?
    // --check ADDRESS FINGERPRINT (and a token in PANDEMONIUM_TOKEN) loads the page without showing anything, for the tests
    let check = CommandLine.arguments.firstIndex(of: "--check").map { Array(CommandLine.arguments[($0 + 1)...]) }

    var address: String { check?.first ?? store.string(forKey: "address") ?? "" }
    var pinKey: String { "pin " + (URL(string: address)?.host ?? "") + ":" + String(URL(string: address)?.port ?? 443) }
    var pin: String? { get { check?.dropFirst().first ?? store.string(forKey: pinKey) } set { store.set(newValue, forKey: pinKey) } }

    func applicationDidFinishLaunching(_ n: Notification) {
        let c = WKWebViewConfiguration()
        if check != nil { c.websiteDataStore = .nonPersistent() }
        c.userContentController.add(self, name: "pandemonium")
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = NSColor(red: 0.016, green: 0.024, blue: 0.043, alpha: 1)
        if check != nil {
            if let token = ProcessInfo.processInfo.environment["PANDEMONIUM_TOKEN"], let host = URL(string: address)?.host, let cookie = HTTPCookie(properties: [.name: "__Host-pandemonium", .value: token, .domain: host, .path: "/", .secure: "TRUE"]) {
                web.configuration.websiteDataStore.httpCookieStore.setCookie(cookie) { self.load() }
            } else { load() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 25) { print("timeout"); exit(2) }
            return
        }
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "Pandemonium"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        window.backgroundColor = web.underPageBackgroundColor
        window.appearance = NSAppearance(named: .darkAqua)
        window.minSize = NSSize(width: 760, height: 520)
        window.isReleasedWhenClosed = false
        note = NSTextField(wrappingLabelWithString: "")
        note.alignment = .center
        note.textColor = .secondaryLabelColor
        note.translatesAutoresizingMaskIntoConstraints = false
        let root = NSView(frame: web.frame)
        web.autoresizingMask = [.width, .height]
        root.addSubview(web)
        root.addSubview(note)
        NSLayoutConstraint.activate([note.centerXAnchor.constraint(equalTo: root.centerXAnchor), note.centerYAnchor.constraint(equalTo: root.centerYAnchor), note.widthAnchor.constraint(lessThanOrEqualToConstant: 520)])
        window.contentView = root
        window.center()
        window.setFrameAutosaveName("console")
        menus()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        UNUserNotificationCenter.current().delegate = self
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        address.isEmpty ? askAddress(nil) : load()
    }

    func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows: Bool) -> Bool { window?.makeKeyAndOrderFront(nil); return true }

    // ---- where the console is ----

    @objc func askAddress(_ sender: Any?) {
        let a = NSAlert(), field = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
        a.messageText = "Where is your console?"
        a.informativeText = "The name or address of the Mac that runs Pandemonium, for example studio.local:8796"
        field.stringValue = address.replacingOccurrences(of: "https://", with: "")
        a.accessoryView = field
        a.addButton(withTitle: "Connect")
        a.addButton(withTitle: "Cancel")
        a.window.initialFirstResponder = field
        guard a.runModal() == .alertFirstButtonReturn else { return }
        var text = field.stringValue.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "https://", with: "").trimmingCharacters(in: CharacterSet(charactersIn: "/")).lowercased()       // WebKit reports host names in small letters
        if !text.contains(":") { text += ":8796" }
        guard URL(string: "https://" + text)?.host != nil else { return askAddress(nil) }
        store.set("https://" + text, forKey: "address")
        load()
    }

    @objc func load() {
        retry?.invalidate()
        guard let url = URL(string: address) else { return }
        web.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15))
    }

    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        note?.isHidden = true
        guard check != nil else { return }
        // Reports whether the page runs and whether its WebSocket gets through the same certificate check.
        let probe = "return await new Promise(r => { const s = new WebSocket('wss://' + location.host + '/ws'); s.onopen = () => r('open'); s.onclose = e => r('closed ' + e.code); })"
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
            self.web.evaluateJavaScript("document.body.dataset.view") { view, _ in
                self.web.callAsyncJavaScript(probe, arguments: [:], in: nil, in: .page) { r in
                    print("page: \(view ?? "?"), socket: \((try? r.get()) ?? "?")"); exit(0)
                }
            }
        }
    }

    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { failed(e) }
    func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { failed(e) }
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { load() }

    func failed(_ e: Error) {
        if check != nil { print("failed: \((e as NSError).domain) \((e as NSError).code)"); exit(1) }
        if (e as NSError).code == NSURLErrorCancelled && refused { return }
        note.stringValue = "\(address.replacingOccurrences(of: "https://", with: "")) does not answer yet. Your sessions keep running.\nTrying again…"
        note.isHidden = false
        retry = Timer.scheduledTimer(withTimeInterval: 4, repeats: false) { [weak self] _ in self?.load() }
    }

    // ---- the certificate: trusted once by you, and only that one from then on ----

    var refused = false
    func webView(_ w: WKWebView, didReceive ch: URLAuthenticationChallenge, completionHandler done: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard ch.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = ch.protectionSpace.serverTrust else { return done(.performDefaultHandling, nil) }
        guard ch.protectionSpace.host == URL(string: address)?.host, let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate], let authority = chain.last else { return done(.cancelAuthenticationChallenge, nil) }
        let seen = fingerprint(authority)
        if pin == nil && check == nil {
            let a = NSAlert()
            a.messageText = "First visit to \(ch.protectionSpace.host)"
            a.informativeText = "Check that this is the fingerprint your Mac shows for \"python -m pandemonium fingerprint\":\n\n\(seen)"
            a.addButton(withTitle: "It is the same")
            a.addButton(withTitle: "Stop")
            if a.runModal() == .alertFirstButtonReturn { pin = seen }
        }
        // The pinned authority must have signed the certificate, for this name, and it must be in date.
        SecTrustSetAnchorCertificates(trust, [authority] as CFArray)
        SecTrustSetAnchorCertificatesOnly(trust, true)
        if pin == seen && SecTrustEvaluateWithError(trust, nil) { refused = false; return done(.useCredential, URLCredential(trust: trust)) }
        refused = true
        done(.cancelAuthenticationChallenge, nil)
        guard check == nil else { print("refused"); exit(3) }
        note.stringValue = pin == nil ? "Not connected." : "This is not the console you trusted before, or its certificate is not valid. Nothing was sent.\n\nIf you set Pandemonium up again, choose \"Forget the Certificate\" in the Console menu."
        note.isHidden = false
    }

    @objc func forget(_ sender: Any?) { store.removeObject(forKey: pinKey); load() }

    // ---- links open in your browser ----

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler done: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = a.request.url else { return done(.cancel) }
        if url.host == URL(string: address)?.host && url.port == URL(string: address)?.port || url.scheme == "about" || url.scheme == "blob" { return done(.allow) }
        outside(url)
        done(.cancel)
    }

    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures f: WKWindowFeatures) -> WKWebView? {
        if let url = a.request.url { outside(url) }
        return nil
    }

    func outside(_ url: URL) { if ["https", "http", "mailto"].contains(url.scheme ?? "") { NSWorkspace.shared.open(url) } }

    // ---- what the page tells us ----

    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == URL(string: address)?.host, let d = m.body as? [String: Any], check == nil else { return }
        if d["type"] as? String == "badge" {
            let n = d["count"] as? Int ?? 0
            NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil
        } else if d["type"] as? String == "notify" {
            let c = UNMutableNotificationContent()
            c.title = d["title"] as? String ?? "Pandemonium"
            c.body = d["body"] as? String ?? ""
            c.sound = .default
            c.userInfo = ["key": d["key"] as? String ?? ""]
            UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: d["key"] as? String ?? UUID().uuidString, content: c, trigger: nil))
        }
    }

    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        tell("open", r.notification.request.content.userInfo["key"] as? String)
        done()
    }

    // ---- menus ----

    func tell(_ what: String, _ arg: String? = nil) { web.callAsyncJavaScript("window.pandemonium?.(what, arg)", arguments: ["what": what, "arg": arg ?? ""], in: nil, in: .page) }
    @objc func command(_ item: NSMenuItem) { window.makeKeyAndOrderFront(nil); tell(item.representedObject as? String ?? "") }

    func menus() {
        let bar = NSMenu()
        func menu(_ title: String, _ items: [NSMenuItem]) { let m = NSMenu(title: title), i = NSMenuItem(); items.forEach(m.addItem); i.submenu = m; bar.addItem(i) }
        func item(_ title: String, _ action: Selector?, _ key: String = "", _ flags: NSEvent.ModifierFlags = .command) -> NSMenuItem { let i = NSMenuItem(title: title, action: action, keyEquivalent: key); i.keyEquivalentModifierMask = flags; return i }
        func page(_ title: String, _ what: String, _ key: String) -> NSMenuItem { let i = item(title, #selector(command), key); i.target = self; i.representedObject = what; return i }
        func own(_ title: String, _ action: Selector, _ key: String = "") -> NSMenuItem { let i = item(title, action, key); i.target = self; return i }
        menu("Pandemonium", [item("About Pandemonium", #selector(NSApplication.orderFrontStandardAboutPanel(_:))), .separator(), page("Settings…", "settings", ","), .separator(), item("Hide Pandemonium", #selector(NSApplication.hide(_:)), "h"),
                             item("Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(), item("Quit Pandemonium", #selector(NSApplication.terminate(_:)), "q")])
        menu("Session", [page("New Session…", "new", "n"), page("Jump to a Session…", "jump", "k"), page("Conversation or Terminal", "flip", "j"), .separator(), page("Accounts and Budget…", "accounts", "")])
        menu("Edit", [item("Undo", Selector(("undo:")), "z"), item("Redo", Selector(("redo:")), "z", [.command, .shift]), .separator(), item("Cut", #selector(NSText.cut(_:)), "x"), item("Copy", #selector(NSText.copy(_:)), "c"), item("Paste", #selector(NSText.paste(_:)), "v"), item("Select All", #selector(NSText.selectAll(_:)), "a")])
        menu("View", [page("Bridge", "bridge", "1"), page("Session", "session", "2"), page("Side by Side", "wall", "3"), .separator(), item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])])
        menu("Console", [own("Reload", #selector(load), "r"), own("Address…", #selector(askAddress)), own("Forget the Certificate", #selector(forget))])
        menu("Window", [item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"), item("Close", #selector(NSWindow.performClose(_:)), "w")])
        NSApp.mainMenu = bar
    }
}

let app = NSApplication.shared, delegate = App()
app.setActivationPolicy(delegate.check == nil ? .regular : .prohibited)
app.delegate = delegate
app.run()
