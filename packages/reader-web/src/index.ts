import type { Clock } from "@clench/host"
import type { Document as ClenchDocument, Settings } from "@clench/host/engine-types"
import { createComponent, createSignal } from "solid-js"
import { render } from "solid-js/web"
import init, { readingMs, Session } from "../../../crates/clench-wasm/pkg/clench.js"
import { ReaderController, type ReaderSession } from "./controller"
import { installFonts } from "./fonts"
import { DEFAULT_PREFERENCES, isDark, paletteFor, parsePreferences, type Preferences } from "./preferences"
import { applyPalette } from "./theme"
import { READER_CSS } from "./styles"
import { ReaderView } from "./view"

export { KEY_WPM_STEP, ReaderController, type Overlay, type ReaderSession, type ReaderState, type View } from "./controller"
export { DEFAULT_GESTURE_CONFIG, ReadingGesture, SpeedScale, type GestureConfig, type GestureEffect } from "./gesture"
export { actionForKey, readerKey, type ReaderKey } from "./input"
export { minutes, sectionsLabel, speedLine } from "./labels"
export * from "./bindings"
export * from "./preferences"
export { SettingsPanel, type SettingsProps } from "./settings"
export { READER_CSS } from "./styles"
export { FONT_CSS, installFonts } from "./fonts"
export * from "./theme"
export { extract, version as engineVersion } from "../../../crates/clench-wasm/pkg/clench.js"

/**
 * Loads the engine from `wasm` (a URL or the module's bytes). Must finish
 * before `mount` or `extract` is called; later calls are no-ops.
 */
export async function loadEngine(wasm: string | URL | BufferSource): Promise<void> {
  await init({ module_or_path: wasm })
}

export interface MountOptions {
  /** Speed to start at; `preferences.defaultWpm` otherwise. */
  wpm?: number
  /** Engine settings beyond the speed; the speed above wins over `settings.wpm`. */
  settings?: Settings
  preferences?: Preferences
  /** Called when the reader's settings sheet changes a preference; the host stores it. */
  onPreferencesChange?: (prefs: Preferences) => void
  /** Shows close controls and binds Esc and `q`; the host removes the reader. */
  onClose?: () => void
  onWpmChange?: (wpm: number) => void
  /** Focus the reader so keys work at once (default true). */
  autoFocus?: boolean
  /** "page" lets the host page show through behind the capture card (the extension overlay). */
  backdrop?: "solid" | "page"
  /**
   * The reader is one part of a page that scrolls, not the whole screen. It
   * then leaves the page its scrolling: the wheel changes speed only while
   * reading, a vertical swipe on the surface scrolls the page instead of
   * changing speed, and the settings button is left out.
   */
  embedded?: boolean
  clock?: Clock
  /** Builds the session; the engine's `Session` by default. */
  createSession?: (doc: ClenchDocument, settings: Settings) => ReaderSession & { free?(): void }
}

export interface ReaderHandle {
  readonly controller: ReaderController
  readonly preferences: Preferences
  setPreferences(prefs: Preferences): void
  /** Stops playback, removes the reader and frees its session. */
  destroy(): void
}

const STYLE_ID = "clench-reader-style"

/** Adds the reader's stylesheet once to the document or shadow root holding `element`, and the fonts to its document. */
export function injectStyles(element: HTMLElement): void {
  const owner = element.ownerDocument
  installFonts(owner)
  const root = element.getRootNode()
  const holder: HTMLElement | ShadowRoot = root instanceof ShadowRoot ? root : owner.head
  if (holder.querySelector(`#${STYLE_ID}`)) return
  const style = owner.createElement("style")
  style.id = STYLE_ID
  style.textContent = READER_CSS
  holder.appendChild(style)
}

/**
 * Mounts a reader for `doc` into `element`, which it fills. The reader makes
 * no assumptions about the page around it: its styles are scoped, its keys
 * are bound to its own root, and it pauses when the page is hidden.
 */
export function mount(element: HTMLElement, doc: ClenchDocument, options: MountOptions = {}): ReaderHandle {
  injectStyles(element)
  const [prefs, setPrefs] = createSignal<Preferences>(parsePreferences(options.preferences ?? DEFAULT_PREFERENCES))
  const wpm = options.wpm ?? options.settings?.wpm ?? prefs().defaultWpm
  const settings: Settings = { ...options.settings, wpm }
  const session = options.createSession ? options.createSession(doc, settings) : new Session(doc, settings)
  const controller = new ReaderController(session, {
    clock: options.clock,
    onClose: options.onClose,
    onWpmChange: options.onWpmChange,
    readingMs,
  })
  const ownerDocument = element.ownerDocument
  const root = ownerDocument.createElement("div")
  root.className = "clench-reader"
  root.tabIndex = -1
  root.setAttribute("role", "region")
  root.setAttribute("aria-label", `clench reader: ${doc.title || "Untitled"}`)
  root.setAttribute("aria-roledescription", "speed reader")
  root.dataset.backdrop = options.backdrop ?? "solid"
  if (options.embedded) root.dataset.embedded = ""
  root.dataset.view = controller.state.view
  // Colour the root before it is attached, so it does not crossfade from the default theme.
  const systemDark = ownerDocument.defaultView?.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false
  applyPalette(root, paletteFor(prefs(), systemDark), isDark(prefs(), systemDark))
  element.appendChild(root)

  const onVisibility = () => {
    if (ownerDocument.visibilityState === "hidden") controller.pause()
  }
  ownerDocument.addEventListener("visibilitychange", onVisibility)

  // Embedded, the reader takes focus only when the visitor gives it; a
  // control removed while focused sends no event, so this stays true then.
  let focusWithin = false
  const onFocusIn = () => (focusWithin = true)
  const onFocusOut = (event: FocusEvent) => (focusWithin = event.relatedTarget instanceof Node && root.contains(event.relatedTarget))
  root.addEventListener("focusin", onFocusIn)
  root.addEventListener("focusout", onFocusOut)

  // A screen change can remove the focused control; keep keys working by
  // returning focus to the reader rather than leaving it on the page body.
  let lastView = controller.state.view
  const unsubscribe = controller.subscribe((state) => {
    if (state.view === lastView) return
    lastView = state.view
    if (options.embedded && !focusWithin) return
    queueMicrotask(() => {
      const active = ownerDocument.activeElement
      if (!active || active === ownerDocument.body || !active.isConnected || !root.contains(active)) {
        const target = root.querySelector<HTMLElement>(".cr-surface") ?? root
        target.focus({ preventScroll: true })
      }
    })
  })

  const onPrefsChange = (next: Preferences) => {
    setPrefs(next)
    options.onPreferencesChange?.(next)
  }
  const dispose = render(() => createComponent(ReaderView, { doc, controller, root, prefs, onPrefsChange, embedded: options.embedded ?? false }), root)
  if (options.autoFocus !== false) root.focus({ preventScroll: true })

  let destroyed = false
  return {
    controller,
    get preferences() {
      return prefs()
    },
    setPreferences(next: Preferences) {
      setPrefs(parsePreferences(next))
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      unsubscribe()
      controller.dispose()
      ownerDocument.removeEventListener("visibilitychange", onVisibility)
      dispose()
      root.remove()
      ;(session as { free?(): void }).free?.()
    },
  }
}
