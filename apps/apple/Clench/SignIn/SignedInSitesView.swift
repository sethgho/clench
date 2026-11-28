import ClenchKit
import ClenchUI
import SwiftUI
import UniformTypeIdentifiers

/// Settings > Signed-in sites: each site signed in to inside clench,
/// whether a session is still stored for it, and Sign out, which clears
/// that site's cookies and website data.
struct SignedInSitesView: View {
    @Environment(\.colors) private var colors
    @State private var hosts: [String] = []
    @State private var signedIn: [String: Bool] = [:]

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Signed-in sites")
                .font(.plexSans(15, .semibold, relativeTo: .headline))
                .foregroundStyle(colors.ink)
            if hosts.isEmpty {
                Text("None yet. When a saved page needs sign-in, Sign in on it to add the site here.")
                    .font(.plexSans(13, relativeTo: .footnote))
                    .foregroundStyle(colors.mute)
            }
            ForEach(hosts, id: \.self) { host in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(host).font(.plexSans(15, relativeTo: .body)).foregroundStyle(colors.ink)
                        Text(status(host)).font(.plexSans(12, relativeTo: .caption)).foregroundStyle(colors.mute)
                    }
                    Spacer()
                    Button("Sign out") { Task { await signOut(host) } }
                        .buttonStyle(.plain)
                        .foregroundStyle(colors.ink)
                        .frame(minHeight: 44)
                }
            }
            #if DEBUG
            RenderedPageExport()
            #endif
        }
        .task { await refresh() }
    }

    private func status(_ host: String) -> String {
        switch signedIn[host] {
        case true?: "Signed in"
        case false?: "No session stored"
        case nil: "Checking…"
        }
    }

    private func refresh() async {
        hosts = SignedInSites().hosts()
        for host in hosts { signedIn[host] = await WebSession.isSignedIn(host) }
    }

    private func signOut(_ host: String) async {
        await WebSession.signOut(host)
        SignedInSites().remove(host)
        await refresh()
    }
}

#if DEBUG
/// Debug builds: render a URL with the signed-in session and save the DOM,
/// to add it under fixtures/ for tuning the extractor.
private struct RenderedPageExport: View {
    @Environment(\.colors) private var colors
    @State private var address = ""
    @State private var document: HTMLFile?
    @State private var exporting = false
    @State private var status = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Debug: export a rendered page").font(.plexMono(12, relativeTo: .caption)).foregroundStyle(colors.mute)
            HStack {
                TextField("https://…", text: $address)
                    .textFieldStyle(.roundedBorder)
                    #if os(iOS)
                    .textInputAutocapitalization(.never)
                    .keyboardType(.URL)
                    #endif
                Button("Render") { Task { await render() } }
                    .disabled(URL(string: address)?.host() == nil)
            }
            if !status.isEmpty {
                Text(status).font(.plexSans(12, relativeTo: .caption)).foregroundStyle(colors.mute)
            }
        }
        .padding(.top, 12)
        .fileExporter(isPresented: $exporting, document: document, contentType: .html,
                      defaultFilename: document?.name ?? "rendered.html") { result in
            if case let .failure(error) = result { status = error.localizedDescription }
        }
    }

    private func render() async {
        guard let url = URL(string: address) else { return }
        status = "Rendering…"
        do {
            let page = try await PageRenderer().render(url)
            let name = "\(url.host() ?? "page")-rendered.html"
            document = HTMLFile(text: page.html, name: name)
            status = page.settledAfter.map { String(format: "Settled after %.1f s, %d bytes", $0, page.html.utf8.count) }
                ?? "Did not settle in 20 s; exporting the DOM as it was"
            exporting = true
        } catch {
            status = "Could not render: \(error.localizedDescription)"
        }
    }
}

private struct HTMLFile: FileDocument {
    static let readableContentTypes: [UTType] = [.html]
    var text: String
    var name = "rendered.html"

    init(text: String, name: String) {
        self.text = text
        self.name = name
    }

    init(configuration: ReadConfiguration) throws {
        text = String(decoding: configuration.file.regularFileContents ?? Data(), as: UTF8.self)
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: Data(text.utf8))
    }
}
#endif
