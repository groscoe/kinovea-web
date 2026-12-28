import Foundation
import AppKit
import WebKit

@MainActor final class Check: NSObject, WKNavigationDelegate {
    var view: WKWebView!
    let page: String
    var pending = false
    init(_ page: String) { self.page = page }
    func run() {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: configuration)
        view.navigationDelegate = self
        if page.hasPrefix("http://127.0.0.1:") || page.hasPrefix("https://groscoe.github.io/kinovea-web/") {
            view.load(URLRequest(url: URL(string: page)!))
        } else {
            let file = URL(fileURLWithPath: page).standardizedFileURL
            view.loadFileURL(file, allowingReadAccessTo: file)
        }
        DispatchQueue.main.asyncAfter(deadline: .now()+60) { print("WebKit check timed out"); exit(2) }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        poll()
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        print(error.localizedDescription)
        exit(1)
    }
    func poll() {
        let js = """
        (()=>{
            const q=s=>document.querySelector(s), state=q('#startup');
            if (!state) return 'FAIL no workbench';
            if (!state.hidden) return state.textContent.includes('Could not start')?'FAIL '+state.textContent:'Starting';
            const count=q('.frame-counter').textContent, badge=q('.quality').textContent;
            if (!window.smoke) {
                window.smoke={count,badge,keys:document.querySelectorAll('.key-row').length};
                q('[data-cmd="next"]').click();
                return 'Starting';
            }
            const result=window.smoke;
            if (!result.next) {
                if(count==='1 / 300')return 'Starting';
                result.next=count;
                q('[data-cmd="menu:Tools"]').click();
                return 'Starting';
            }
            if(!result.chart){
                if(!q('[data-item=angular]'))return 'Starting';
                q('[data-item=angular]').click();
                result.chart=true;return 'Starting';
            }
            if(!q('.graph-summary'))return 'Starting';
            result.summary=q('.graph-summary').textContent;
            result.engine=navigator.userAgent;
            return (result.count==='1 / 300'&&result.next==='2 / 300'&&result.keys===4&&result.summary.includes('Maximum')?'PASS ':'FAIL ')+JSON.stringify(result);
        })()
        """
        view.evaluateJavaScript(js) { value, error in
            if let error = error { print(error); exit(1) }
            if let result = value as? String, result.hasPrefix("PASS") || result.hasPrefix("FAIL") {
                print(result)
                exit(result.hasPrefix("PASS") ? 0 : 1)
            }
            DispatchQueue.main.asyncAfter(deadline: .now()+0.12) { self.poll() }
        }
    }
}
@main struct WebKitTest {
    @MainActor static func main() {
        guard CommandLine.arguments.count == 2 else { fatalError("Pass a local page path, a loopback URL or the Kinovea Web deployment") }
        let app = NSApplication.shared
        _ = app.setActivationPolicy(.prohibited)
        let check = Check(CommandLine.arguments[1])
        check.run()
        withExtendedLifetime(check) { app.run() }
    }
}
