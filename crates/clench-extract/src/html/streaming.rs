//! Completes React streaming server rendering the way the browser would.
//!
//! A page streamed with React's `renderToPipeableStream` first sends a
//! Suspense boundary holding a placeholder:
//!
//! ```html
//! <!--$?--><template id="B:0"></template>…loading skeleton…<!--/$-->
//! ```
//!
//! and later, in the same response, the real content in a hidden element
//! plus a script call that swaps it in:
//!
//! ```html
//! <div hidden id="S:0">…content…</div><script>$RC("B:0","S:0")</script>
//! ```
//!
//! `$RC` deletes the placeholder and the skeleton up to the boundary's
//! closing `<!--/$-->` and moves the hidden element's children there. Without
//! JavaScript the content stays hidden and the page reads as its skeleton.
//! [`run`] performs the same swap, and only for pairs the page itself names
//! in an `$RC("B:n","S:n")` call. Nodes are moved, never edited.

use std::borrow::Cow;

use dom_smoothie::dom_query::{Document as Dom, NodeRef};

/// The `(boundary, segment)` id pairs named by `$RC("B:n","S:n")` calls in
/// the page's scripts, in order.
fn completions(dom: &Dom) -> Vec<(String, String)> {
    let mut pairs = Vec::new();
    for script in dom.select("script").nodes() {
        let text = script.text();
        let mut rest: &str = &text;
        while let Some(at) = rest.find("$RC(") {
            rest = &rest[at + 4..];
            let Some(end) = rest.find(')') else { break };
            let args: Vec<String> = rest[..end]
                .split(',')
                .map(|a| a.trim().trim_matches(['"', '\'']).to_string())
                .collect();
            if let [b, s, ..] = args.as_slice() {
                if b.starts_with("B:") && s.starts_with("S:") {
                    pairs.push((b.clone(), s.clone()));
                }
            }
        }
    }
    pairs
}

fn comment_data(n: &NodeRef) -> Option<String> {
    if !n.is_comment() {
        return None;
    }
    let html = n.html().to_string();
    let inner = html.strip_prefix("<!--")?.strip_suffix("-->")?;
    Some(inner.to_string())
}

fn by_id<'a>(dom: &'a Dom, id: &str) -> Option<NodeRef<'a>> {
    let sel = format!(r#"[id="{}"]"#, id.replace('"', ""));
    let nodes = dom.select(&sel).nodes().to_vec();
    match nodes.as_slice() {
        [only] => Some(*only),
        _ => None,
    }
}

/// Swaps one boundary. Returns false, changing nothing, unless the page has
/// exactly the shape React produces.
fn complete(dom: &Dom, boundary: &str, segment: &str) -> bool {
    let (Some(placeholder), Some(content)) = (by_id(dom, boundary), by_id(dom, segment)) else {
        return false;
    };
    if !placeholder.has_name("template") || !content.has_attr("hidden") {
        return false;
    }
    let Some(open) = placeholder.prev_sibling() else {
        return false;
    };
    if comment_data(&open).as_deref() != Some("$?") {
        return false;
    }
    // Find the matching close, skipping nested boundaries.
    let mut doomed = Vec::new();
    let mut depth = 0usize;
    let mut cursor = open.next_sibling();
    let close = loop {
        let Some(n) = cursor else { return false };
        match comment_data(&n).as_deref() {
            Some("/$") if depth == 0 => break n,
            Some("/$") => depth -= 1,
            Some("$" | "$?" | "$!") => depth += 1,
            _ => {}
        }
        doomed.push(n);
        cursor = n.next_sibling();
    };
    for n in doomed {
        n.remove_from_parent();
    }
    for child in content.children() {
        close.insert_before(&child);
    }
    content.remove_from_parent();
    true
}

/// `html` with every streamed boundary the page completes swapped in.
/// Returns the input untouched when there is none.
pub(super) fn run(html: &str) -> Cow<'_, str> {
    if !html.contains("$RC(") {
        return Cow::Borrowed(html);
    }
    let dom = Dom::from(html);
    let mut changed = false;
    for (b, s) in completions(&dom) {
        changed |= complete(&dom, &b, &s);
    }
    if changed {
        Cow::Owned(dom.html().to_string())
    } else {
        Cow::Borrowed(html)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCRIPT: &str = r#"<script>$RC("B:0","S:0")</script>"#;

    fn body(html: &str) -> String {
        let out = run(html).into_owned();
        let dom = Dom::from(out.as_str());
        dom.select("body").html().to_string()
    }

    #[test]
    fn swaps_content_into_the_boundary() {
        let html = format!(
            r#"<body><main><!--$?--><template id="B:0"></template><p>Loading…</p><!--/$--></main><div hidden id="S:0"><p>Real words.</p><p>More.</p></div>{SCRIPT}</body>"#
        );
        let out = body(&html);
        assert!(
            out.contains("<main><!--$?--><p>Real words.</p><p>More.</p><!--/$--></main>"),
            "{out}"
        );
        assert!(!out.contains("Loading"));
        assert!(!out.contains(r#"id="S:0""#));
    }

    #[test]
    fn skips_nested_boundaries_inside_the_fallback() {
        let html = format!(
            r#"<body><!--$?--><template id="B:0"></template><!--$--><i>inner</i><!--/$--><b>skel</b><!--/$--><em>after</em><div hidden id="S:0">done</div>{SCRIPT}</body>"#
        );
        let out = body(&html);
        assert!(
            out.contains("<!--$?-->done<!--/$--><em>after</em>"),
            "{out}"
        );
    }

    #[test]
    fn leaves_pages_without_the_call_alone() {
        let html = r#"<body><!--$?--><template id="B:0"></template>x<!--/$--><div hidden id="S:0">y</div></body>"#;
        assert!(matches!(run(html), Cow::Borrowed(_)));
        let html = format!(r#"<body><div hidden id="S:0">y</div>{SCRIPT}</body>"#);
        assert!(matches!(run(&html), Cow::Borrowed(_)), "no placeholder");
        let html = format!(
            r#"<body><template id="B:0"></template>x<!--/$--><div hidden id="S:0">y</div>{SCRIPT}</body>"#
        );
        assert!(matches!(run(&html), Cow::Borrowed(_)), "no opening marker");
        let html = format!(
            r#"<body><!--$?--><template id="B:0"></template>x<div hidden id="S:0">y</div>{SCRIPT}</body>"#
        );
        assert!(matches!(run(&html), Cow::Borrowed(_)), "no closing marker");
        let html = format!(
            r#"<body><!--$?--><template id="B:0"></template>x<!--/$--><div id="S:0">y</div>{SCRIPT}</body>"#
        );
        assert!(matches!(run(&html), Cow::Borrowed(_)), "segment not hidden");
    }
}
