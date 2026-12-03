/** Messages between the page overlay and the reader frame inside it. */
export type ToReader =
  /** The tab's rendered markup. */
  | { type: "clench:doc"; html: string; url: string }
  /** The file the tab shows, when the tab's markup does not hold its text. */
  | { type: "clench:file"; bytes: ArrayBuffer; contentType: string; url: string }
  /** That file is still being fetched. */
  | { type: "clench:fetching" }
  /** That file could not be had. `reason` finishes the sentence "Could not read this PDF: ...". */
  | { type: "clench:failed"; reason: string }
export type FromReader = { type: "clench:ready" } | { type: "clench:close" }

export function isFromReader(data: unknown): data is FromReader {
  if (typeof data !== "object" || data === null || !("type" in data)) return false
  return data.type === "clench:ready" || data.type === "clench:close"
}

export function isToReader(data: unknown): data is ToReader {
  if (typeof data !== "object" || data === null || !("type" in data)) return false
  const text = (key: string): boolean => key in data && typeof (data as Record<string, unknown>)[key] === "string"
  switch (data.type) {
    case "clench:doc":
      return text("html") && text("url")
    case "clench:file":
      return "bytes" in data && data.bytes instanceof ArrayBuffer && text("contentType") && text("url")
    case "clench:fetching":
      return true
    case "clench:failed":
      return text("reason")
    default:
      return false
  }
}

/** Declared UTF-8 because a JavaScript string re-encodes as UTF-8, whatever the page's own `<meta charset>` says. */
export const HTML_CONTENT_TYPE = "text/html; charset=utf-8"
