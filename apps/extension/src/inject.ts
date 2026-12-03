/**
 * Runs inside the tab (via `chrome.scripting.executeScript({ func })`), so it
 * must not reference anything outside its own body: no imports, no closures.
 * Opens the reader over the page, or removes it when it is already open.
 *
 * A PDF tab's document is only the viewer's shell, so there the file is
 * fetched again from the tab's own address (the browser's cache answers when
 * it can) and its bytes are handed over instead of the markup.
 */
export function toggleOverlay(readerUrl: string, closeKey: { code: string; shift: boolean; ctrl: boolean; alt: boolean; meta: boolean }, maxBytes: number): void {
  const KEY = "__clenchOverlayClose"
  const registry = globalThis as unknown as Record<string, unknown>
  const existing = registry[KEY]
  if (typeof existing === "function") {
    existing()
    return
  }

  const pageUrl = location.href
  const fetching = new AbortController()
  let settled = false
  const source: Promise<{ message: Record<string, unknown>; transfer: Transferable[] }> =
    document.contentType === "application/pdf"
      ? fetch(pageUrl, { cache: "force-cache", signal: fetching.signal })
          .then(async (response) => {
            if (!response.ok) return { message: { type: "clench:failed", reason: `the site answered ${response.status} when asked for the file again.` }, transfer: [] }
            const tooLarge = { message: { type: "clench:failed", reason: `the file is larger than ${Math.round(maxBytes / 1048576)} MB.` }, transfer: [] }
            if (Number(response.headers.get("content-length")) > maxBytes) return tooLarge
            const bytes = await response.arrayBuffer()
            if (bytes.byteLength > maxBytes) return tooLarge
            return { message: { type: "clench:file", bytes, contentType: "application/pdf", url: pageUrl }, transfer: [bytes] }
          })
          .catch(() => ({ message: { type: "clench:failed", reason: "the file could not be fetched again from its address." }, transfer: [] }))
      : Promise.resolve({ message: { type: "clench:doc", html: document.documentElement.outerHTML, url: pageUrl }, transfer: [] })
  void source.then(() => {
    settled = true
  })
  const readerOrigin = new URL(readerUrl).origin
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const scrollX = window.scrollX
  const scrollY = window.scrollY

  const host = document.createElement("div")
  host.setAttribute("style", "all: initial; position: fixed; inset: 0; z-index: 2147483647; display: block;")
  const shadow = host.attachShadow({ mode: "closed" })
  const frame = document.createElement("iframe")
  frame.setAttribute("title", "clench reader")
  // Percentages, not vw and vh: those include the page's scrollbars, which are drawn over the frame.
  frame.setAttribute("style", "position: fixed; inset: 0; width: 100%; height: 100%; border: 0; margin: 0; padding: 0; color-scheme: normal; background: transparent;")
  frame.src = readerUrl
  shadow.appendChild(frame)

  const onMessage = (event: MessageEvent): void => {
    if (event.source !== frame.contentWindow || event.origin !== readerOrigin) return
    const data: unknown = event.data
    if (typeof data !== "object" || data === null || !("type" in data)) return
    if (data.type === "clench:ready") {
      if (!settled) frame.contentWindow?.postMessage({ type: "clench:fetching" }, readerOrigin)
      frame.focus()
      void source.then(({ message, transfer }) => {
        frame.contentWindow?.postMessage(message, readerOrigin, transfer)
        // Again, because a PDF viewer that was still starting takes the keyboard for itself.
        if (host.isConnected) frame.focus()
      })
    } else if (data.type === "clench:close") {
      close()
    }
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (
      event.code === closeKey.code &&
      event.shiftKey === closeKey.shift &&
      event.ctrlKey === closeKey.ctrl &&
      event.altKey === closeKey.alt &&
      event.metaKey === closeKey.meta
    ) {
      close()
    }
  }

  function close(): void {
    fetching.abort()
    window.removeEventListener("message", onMessage)
    window.removeEventListener("keydown", onKeyDown, true)
    host.remove()
    delete registry[KEY]
    window.scrollTo(scrollX, scrollY)
    if (previousFocus && previousFocus.isConnected) previousFocus.focus({ preventScroll: true })
  }

  window.addEventListener("message", onMessage)
  window.addEventListener("keydown", onKeyDown, true)
  registry[KEY] = close
  document.documentElement.appendChild(host)
}
