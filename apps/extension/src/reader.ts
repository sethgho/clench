import { ExtractError, extractWith, isEngineCrash, messageOf } from "@clench/host"
import type { Document } from "@clench/host/engine-types"
import { extract, DEFAULT_KEYS, injectStyles, loadEngine, matchesBinding, mount, parsePreferences, type Preferences, type ReaderHandle } from "@clench/reader-web"
import wasmUrl from "../../../crates/clench-wasm/pkg/clench_bg.wasm?url"
import { HTML_CONTENT_TYPE, isToReader, type FromReader } from "./protocol"
import { loadPreferences, PREFERENCES_KEY, savePreferences } from "./storage"

const host = document.getElementById("reader")
if (!host) throw new Error("reader host missing")

let handle: ReaderHandle | undefined
let prefs: Preferences | undefined
const area = (() => {
  try {
    return chrome.storage.local
  } catch {
    return undefined
  }
})()

function send(message: FromReader): void {
  window.parent.postMessage(message, "*")
}

function notice(text: string): void {
  if (!host) return
  injectStyles(host)
  host.replaceChildren()
  const box = document.createElement("div")
  box.className = "notice cr-settings"
  box.setAttribute("role", "alert")
  const p = document.createElement("p")
  p.textContent = text
  const close = document.createElement("button")
  close.type = "button"
  close.className = "cr-done"
  close.textContent = "Close"
  close.addEventListener("click", () => send({ type: "clench:close" }))
  box.append(p, close)
  host.append(box)
  close.focus()
}

function store(next: Preferences): void {
  prefs = next
  void savePreferences(area, next)
}

async function open(bytes: Uint8Array, contentType: string, url: string): Promise<void> {
  try {
    await loadEngine(chrome.runtime.getURL(new URL(wasmUrl, location.href).pathname))
  } catch (error) {
    notice(`The reading engine could not be loaded: ${messageOf(error)}`)
    return
  }
  let doc: Document
  try {
    doc = extractWith(extract, bytes, contentType, url)
  } catch (error) {
    const crashed = isEngineCrash(error)
    notice(`Could not read this page: ${error instanceof ExtractError ? error.message : messageOf(error)}${crashed ? " Reload the page to try again." : ""}`)
    return
  }
  if (doc.word_count === 0) {
    notice("Nothing to read: no readable text was found on this page.")
    return
  }
  prefs = await loadPreferences(area)
  host?.replaceChildren()
  handle = mount(host as HTMLElement, doc, {
    preferences: prefs,
    backdrop: "page",
    onPreferencesChange: store,
    onClose: () => send({ type: "clench:close" }),
    onWpmChange: (defaultWpm) => {
      if (!prefs) return
      store({ ...prefs, defaultWpm })
      handle?.setPreferences(prefs)
    },
  })
}

window.addEventListener("message", (event) => {
  if (event.source !== window.parent || !isToReader(event.data)) return
  const message = event.data
  if (message.type === "clench:doc") void open(new TextEncoder().encode(message.html), HTML_CONTENT_TYPE, message.url)
  else if (message.type === "clench:file") void open(new Uint8Array(message.bytes), message.contentType, message.url)
  else if (message.type === "clench:fetching") notice("Getting this PDF from its address …")
  else notice(`Could not read this PDF: ${message.reason}`)
})

// Settings changed in another tab's reader apply here too.
try {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    const change = changes[PREFERENCES_KEY]
    if (areaName !== "local" || !change || !handle) return
    prefs = parsePreferences(change.newValue)
    handle.setPreferences(prefs)
  })
} catch {}

// The reader handles Esc itself (closing its help or settings first); this
// catches an Esc pressed while focus is outside it, such as on a notice.
document.addEventListener("keydown", (event) => {
  if (!event.defaultPrevented && matchesBinding(event, (prefs?.keys ?? DEFAULT_KEYS).close)) send({ type: "clench:close" })
})

send({ type: "clench:ready" })
