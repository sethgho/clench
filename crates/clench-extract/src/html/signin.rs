//! Structural evidence that a page shows a sign-in wall instead of its
//! content.
//!
//! Only markup is read: password fields, login forms, links into a login or
//! sign-up flow, and the marks of an application shell that never rendered
//! its content (an unresolved streaming placeholder, a loading region, a
//! `<noscript>` notice, almost no text in a large page). The words of the
//! page are not consulted, and nothing found here removes or edits a block.

use dom_smoothie::dom_query::{Document as Dom, NodeRef};

use super::fallback::is_visible;
use crate::text::collapse;

/// Substrings of a link target or form action that lead into a login or
/// sign-up flow.
const FLOW_TOKENS: &[&str] = &[
    "login",
    "log-in",
    "log_in",
    "signin",
    "sign-in",
    "sign_in",
    "signup",
    "sign-up",
    "sign_up",
    "mode=login",
    "mode=signup",
    "/session/new",
];

/// A page whose bytes outnumber the extracted text's characters by more than
/// this factor is an application shell rather than a document.
const THIN_PAGE_FACTOR: usize = 200;

/// What the markup says about a sign-in wall.
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct SignInSignals {
    /// A visible `<input type="password">`.
    pub password: bool,
    /// A visible form posting to a login endpoint or asking for a username.
    pub login_form: bool,
    /// A link into a login or sign-up flow.
    pub flow_link: bool,
    /// The page is an application shell that did not render its content.
    pub app_shell: bool,
}

impl SignInSignals {
    /// The page itself asks for credentials.
    pub fn asks_for_credentials(&self) -> bool {
        self.password || self.login_form
    }

    /// A sign-in flow is offered on a page that rendered nothing else.
    pub fn shell_with_sign_in(&self) -> bool {
        self.flow_link && self.app_shell
    }
}

fn leads_to_flow(target: &str) -> bool {
    let t = target.to_ascii_lowercase();
    FLOW_TOKENS.iter().any(|k| t.contains(k))
}

fn is_login_form(form: &NodeRef) -> bool {
    if form.attr("action").is_some_and(|a| leads_to_flow(&a)) {
        return true;
    }
    form.descendants_it()
        .filter(|n| n.has_name("input"))
        .any(|i| {
            let autocomplete = i
                .attr("autocomplete")
                .unwrap_or_default()
                .to_ascii_lowercase();
            autocomplete.split_whitespace().any(|t| {
                matches!(
                    t,
                    "username" | "current-password" | "one-time-code" | "webauthn"
                )
            })
        })
}

/// A visible loading region: `aria-busy="true"`, or `role="status"` wrapping
/// placeholder elements but no text.
fn loading_region(page: &Dom) -> bool {
    page.select(r#"[aria-busy="true"], [role="status"]"#)
        .nodes()
        .iter()
        .any(|n| {
            is_visible(n)
                && (n.attr("aria-busy").is_some_and(|v| &*v == "true")
                    || (n.children().iter().any(|c| c.is_element())
                        && collapse(&n.text()).is_empty()))
        })
}

/// Reads the signals. `text_chars` is the length of the extracted text and
/// `page_bytes` the size of the HTML.
pub(super) fn signals(page: &Dom, text_chars: usize, page_bytes: usize) -> SignInSignals {
    let password = page.select("input").nodes().iter().any(|i| {
        i.attr("type")
            .is_some_and(|t| t.eq_ignore_ascii_case("password"))
            && is_visible(i)
    });
    let login_form = page
        .select("form")
        .nodes()
        .iter()
        .any(|f| is_visible(f) && is_login_form(f));
    let flow_link = page
        .select("a[href]")
        .nodes()
        .iter()
        .any(|a| a.attr("href").is_some_and(|h| leads_to_flow(&h)));
    let unresolved_stream = page
        .select("template[id]")
        .nodes()
        .iter()
        .any(|t| t.attr("id").is_some_and(|id| id.starts_with("B:")));
    let noscript_notice = page
        .select("body noscript")
        .nodes()
        .iter()
        .any(|n| !collapse(&n.text()).is_empty());
    let thin = text_chars.saturating_mul(THIN_PAGE_FACTOR) < page_bytes;
    SignInSignals {
        password,
        login_form,
        flow_link,
        app_shell: unresolved_stream || loading_region(page) || noscript_notice || thin,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read(html: &str) -> SignInSignals {
        signals(&Dom::from(html), 1_000, html.len())
    }

    #[test]
    fn password_field_counts_only_when_visible() {
        assert!(read(r#"<form><input type="Password"></form>"#).password);
        assert!(!read(r#"<form hidden><input type="password"></form>"#).password);
        assert!(!read(r#"<input type="text">"#).password);
    }

    #[test]
    fn login_forms_by_action_or_autocomplete() {
        assert!(read(r#"<form action="/account/login"><input></form>"#).login_form);
        assert!(read(r#"<form><input autocomplete="username"></form>"#).login_form);
        assert!(!read(r#"<form action="/search"><input name="q"></form>"#).login_form);
    }

    #[test]
    fn app_shell_marks() {
        let shell = |h: &str| read(h).app_shell;
        assert!(shell(r#"<body><template id="B:3"></template></body>"#));
        assert!(shell(
            r#"<body><div role="status"><div></div></div></body>"#
        ));
        assert!(!shell(r#"<body><div role="status">Saved.</div></body>"#));
        assert!(!shell(r#"<body><div role="status"></div></body>"#));
        assert!(shell(
            r#"<body><noscript>You need JavaScript.</noscript></body>"#
        ));
        assert!(signals(&Dom::from("<p>x</p>"), 10, 10_000).app_shell);
    }

    #[test]
    fn flow_links() {
        assert!(read(r#"<a href="/i/flow/login">x</a>"#).flow_link);
        assert!(read(r#"<a href="/onboarding?mode=signup">x</a>"#).flow_link);
        assert!(!read(r#"<a href="/about">Log in</a>"#).flow_link);
    }
}
