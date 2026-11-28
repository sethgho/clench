import SwiftUI

/// "Needs sign-in to x.com" with a Sign in action: shown instead of a page
/// whose content the engine found behind a sign-in wall.
public struct SignInNotice: View {
    let host: String
    let detail: String?
    let onSignIn: (() -> Void)?
    @Environment(\.colors) private var colors

    public init(host: String, detail: String? = nil, onSignIn: (() -> Void)?) {
        self.host = host
        self.detail = detail
        self.onSignIn = onSignIn
    }

    public var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Needs sign-in to \(host)")
                    .font(.plexSans(14, .medium, relativeTo: .subheadline))
                    .foregroundStyle(colors.ink)
                if let detail {
                    Text(detail).font(.plexSans(13, relativeTo: .footnote)).foregroundStyle(colors.mute)
                }
            }
            Spacer(minLength: 0)
            if let onSignIn {
                Button("Sign in", action: onSignIn)
                    .font(.plexSans(15, .medium, relativeTo: .body))
                    .foregroundStyle(colors.ink)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 44)
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(colors.mute, lineWidth: 1.5))
                    .buttonStyle(.plain)
            }
        }
        .accessibilityElement(children: .combine)
    }
}
