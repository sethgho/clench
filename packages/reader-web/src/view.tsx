/** @jsxImportSource solid-js */
import { finishedSummary, fmt, notRead, siteLabel, warnings } from "@clench/host"
import type { Document, Frame } from "@clench/host/engine-types"
import { createEffect, createMemo, createSignal, For, Match, on, onCleanup, onMount, Show, Switch, type Accessor, type JSX } from "solid-js"
import type { ReaderController, ReaderState } from "./controller"
import { ReadingGesture, SpeedScale, type GestureEffect } from "./gesture"
import { bindingLabel, type KeyBinding, type KeyBindings } from "./bindings"
import { readerKey } from "./input"
import { minutes, sectionsLabel, speedLine } from "./labels"
import { paletteFor, isDark, touchModeFor, WORD_SIZE_PX, type Preferences } from "./preferences"
import { SettingsPanel } from "./settings"
import { applyPalette } from "./theme"

export interface ViewProps {
  doc: Document
  controller: ReaderController
  /** The reader's root element: keys, wheel and theme live on it. */
  root: HTMLElement
  prefs: Accessor<Preferences>
  onPrefsChange: (next: Preferences) => void
  /** The reader sits inside a page that scrolls; see `MountOptions.embedded`. */
  embedded?: boolean
}

/** Below this width the reader uses the phone layout. */
export const WIDE_MIN_WIDTH = 700
/** How long the speed tape and the sentence strip stay after a key, ms. */
const SHOW_MS = 900
/** How long the speed tape stays once a drag holds still, ms. */
const DIAL_STILL_MS = 600

const isFormField = (el: EventTarget | null) => el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)

/** A control other than the reading surface, which keeps its own Space and Return. */
const isOtherControl = (el: EventTarget | null, surface: HTMLElement | undefined) =>
  el instanceof HTMLElement && el !== surface && (el.tagName === "BUTTON" || el.tagName === "A" || el.getAttribute("role") === "slider")

function Wordmark() {
  return (
    <span class="cr-wordmark" role="img" aria-label="clench">
      <span aria-hidden="true">cl</span>
      <span class="cr-e" aria-hidden="true">
        e
      </span>
      <span aria-hidden="true">nch</span>
    </span>
  )
}

const ICONS = {
  chevronDown: () => <path d="M5 8l5 5 5-5" />,
  sliders: () => (
    <>
      <path d="M3 6h7M14 6h3M3 14h3M10 14h7" />
      <circle cx="12" cy="6" r="2" />
      <circle cx="8" cy="14" r="2" />
    </>
  ),
}

function Icon(props: { name: keyof typeof ICONS }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      {ICONS[props.name]()}
    </svg>
  )
}

/** The document map drawn across, as on the capture card and the end of an item. */
function Barcode(props: { controller: ReaderController; height: number; done?: boolean }) {
  const ticks = props.controller.ticks
  return (
    <div class="cr-barcode" aria-hidden="true" style={{ height: `${props.height}px`, "max-width": `${ticks.length * 5}px` }}>
      <For each={ticks}>
        {(t) => {
          const h = t.heading ? props.height : Math.round(props.height * (0.3 + 0.45 * (t.weight / 1000)))
          const color = props.done ? "var(--cr-faint)" : t.heading ? "var(--cr-ink)" : "var(--cr-mute)"
          return <span style={{ width: `${t.heading ? 2 : 1}px`, height: `${h}px`, background: color }} />
        }}
      </For>
    </div>
  )
}

export function ReaderView(props: ViewProps) {
  const controller = props.controller
  const root = props.root
  const [state, setState] = createSignal<ReaderState>(controller.state)
  onCleanup(controller.subscribe(setState))
  const frame = () => state().frame
  const playing = () => frame().state === "playing"

  // Layout: phone sizes below WIDE_MIN_WIDTH; hints for touch or a pointer and keys.
  const [width, setWidth] = createSignal(root.clientWidth || 1024)
  const [height, setHeight] = createSignal(root.clientHeight || 768)
  const wide = () => width() >= WIDE_MIN_WIDTH
  const win = root.ownerDocument.defaultView
  const coarse = win?.matchMedia?.("(pointer: coarse)").matches ?? false
  const [touch, setTouch] = createSignal(coarse)
  onMount(() => {
    const Observer = win?.ResizeObserver
    if (!Observer) return
    const observer = new Observer(() => {
      setWidth(root.clientWidth)
      setHeight(root.clientHeight)
    })
    observer.observe(root)
    onCleanup(() => observer.disconnect())
  })
  createEffect(() => {
    root.dataset.layout = wide() ? "wide" : "compact"
    root.dataset.input = touch() ? "touch" : "pointer"
    root.dataset.view = state().view
    if (playing()) root.dataset.playing = ""
    else delete root.dataset.playing
  })

  // Theme: the palette follows the setting; a system light/dark flip waits for a pause.
  const media = win?.matchMedia?.("(prefers-color-scheme: dark)")
  const [systemDark, setSystemDark] = createSignal(media?.matches ?? false)
  let pendingDark: boolean | undefined
  const onScheme = (e: MediaQueryListEvent) => {
    if (playing()) pendingDark = e.matches
    else setSystemDark(e.matches)
  }
  media?.addEventListener?.("change", onScheme)
  onCleanup(() => media?.removeEventListener?.("change", onScheme))
  createEffect(
    on(playing, (p) => {
      if (!p && pendingDark !== undefined) {
        setSystemDark(pendingDark)
        pendingDark = undefined
      }
    }),
  )
  // A theme change crossfades (300 ms); changing screens does not.
  let shownPalette = root.style.getPropertyValue("--cr-bg")
  let fadeTimer: ReturnType<typeof setTimeout> | undefined
  createEffect(() => {
    const prefs = props.prefs()
    const p = paletteFor(prefs, systemDark())
    if (shownPalette && shownPalette !== p.bg) {
      root.dataset.crossfade = ""
      clearTimeout(fadeTimer)
      fadeTimer = setTimeout(() => delete root.dataset.crossfade, 320)
    }
    shownPalette = p.bg
    applyPalette(root, p, isDark(prefs, systemDark()))
  })
  onCleanup(() => clearTimeout(fadeTimer))

  // Gestures: one machine for the pointer, one for the space bar.
  const gesture = new ReadingGesture({ touch: touchModeFor(props.prefs().readingControl) })
  const spaceGesture = new ReadingGesture({ touch: touchModeFor(props.prefs().readingControl) })
  createEffect(() => {
    const touch = touchModeFor(props.prefs().readingControl)
    gesture.config = { ...gesture.config, touch }
    spaceGesture.config = { ...spaceGesture.config, touch }
  })
  createEffect(
    on(playing, (p) => {
      if (p) return
      if (gesture.latched && !gesture.pressed) gesture.reset()
      if (spaceGesture.latched && !spaceGesture.pressed) spaceGesture.reset()
    }),
  )

  // Transient chrome: the speed tape and the sentence strip.
  const [dialShown, setDialShown] = createSignal(false)
  const [stripShown, setStripShown] = createSignal(false)
  let dialTimer: ReturnType<typeof setTimeout> | undefined
  let stripTimer: ReturnType<typeof setTimeout> | undefined
  const showDial = (ms: number) => {
    setDialShown(true)
    clearTimeout(dialTimer)
    dialTimer = setTimeout(() => setDialShown(false), ms)
  }
  const hideDial = () => {
    clearTimeout(dialTimer)
    setDialShown(false)
  }
  const showStrip = () => {
    setStripShown(true)
    clearTimeout(stripTimer)
    stripTimer = setTimeout(() => setStripShown(false), SHOW_MS)
  }
  onCleanup(() => {
    clearTimeout(dialTimer)
    clearTimeout(stripTimer)
  })
  createEffect(() => {
    if (stripShown()) root.dataset.strip = ""
    else delete root.dataset.strip
  })

  const apply = (effects: GestureEffect[], dialMs = DIAL_STILL_MS) => {
    for (const e of effects) {
      switch (e.type) {
        case "play":
          controller.play()
          break
        case "pause":
          controller.pause()
          break
        case "setWpm":
          if (e.wpm !== frame().wpm) controller.setWpm(e.wpm)
          showDial(dialMs)
          break
        case "stepSentence":
          controller.stepSentence(e.delta)
          showStrip()
          break
      }
    }
  }

  // Where the hints begin, so the sentence above them knows how much room it has.
  const [hintsTop, setHintsTop] = createSignal<number | undefined>(undefined)
  let hintsObserver: ResizeObserver | undefined
  const watchHints = (el: HTMLDivElement) => {
    const measure = () => setHintsTop(el.isConnected ? el.offsetTop : undefined)
    hintsObserver?.disconnect()
    const Observer = win?.ResizeObserver
    if (Observer) {
      hintsObserver = new Observer(measure)
      hintsObserver.observe(el)
      hintsObserver.observe(root)
    }
    queueMicrotask(measure)
  }
  onCleanup(() => hintsObserver?.disconnect())

  // Focus: overlays take focus and give it back.
  let surface: HTMLButtonElement | undefined
  let settingsButton: HTMLButtonElement | undefined
  let returnFocus: HTMLElement | undefined
  const focusHome = () => {
    const target = returnFocus?.isConnected ? returnFocus : (surface ?? root)
    returnFocus = undefined
    queueMicrotask(() => target.focus({ preventScroll: true }))
  }
  const openSettings = () => {
    returnFocus = settingsButton
    controller.openSettings()
  }
  const closeOverlay = () => {
    controller.closeOverlay()
    focusHome()
  }
  const close = () => controller.act({ type: "quit" })

  // Keys, as on the Mac by default: hold Space, ↑ ↓ speed, ← → sentence, Esc leaves.
  const keys = () => props.prefs().keys
  const onKeyDown = (event: KeyboardEvent) => {
    if (isFormField(event.target)) return
    const key = readerKey(event, "down", keys())
    if (!key) {
      // An unbound Space or Return must not fall through to the surface button's own activation.
      if (event.target === surface && (event.key === " " || event.key === "Enter")) event.preventDefault()
      return
    }
    const s = state()
    if (s.overlay) {
      if (key.type === "escape" || (key.type === "action" && key.action.type === "help" && s.overlay === "help")) {
        event.preventDefault()
        closeOverlay()
      }
      return
    }
    if ((key.type === "spaceDown" || key.type === "enter" || key.type === "repeat") && isOtherControl(event.target, surface)) return
    if (key.type === "escape" || (key.type === "action" && key.action.type === "quit")) {
      if (!controller.closable) return
      event.preventDefault()
      close()
      return
    }
    event.preventDefault()
    if (key.type === "repeat") return
    if (key.type === "action" && key.action.type === "help") {
      returnFocus = root.ownerDocument.activeElement instanceof HTMLElement ? root.ownerDocument.activeElement : undefined
      controller.act(key.action)
      return
    }
    switch (s.view) {
      case "ready":
        if (key.type === "spaceDown" || key.type === "enter") controller.open()
        return
      case "finished":
        if (key.type === "spaceDown" || key.type === "enter" || (key.type === "action" && key.action.type === "restart")) controller.act({ type: "restart" })
        return
      case "reading":
        break
    }
    switch (key.type) {
      case "spaceDown":
        apply(spaceGesture.down(0, 0, event.timeStamp, playing(), frame().wpm))
        return
      case "enter":
        controller.act({ type: "toggle" })
        return
      case "wpm":
        controller.nudgeWpm(key.delta)
        showDial(SHOW_MS)
        return
      case "sentence":
        controller.stepSentence(key.delta)
        showStrip()
        return
      case "action":
        controller.act(key.action)
        return
    }
  }
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.target === surface && event.key === " ") event.preventDefault()
    if (readerKey(event, "up", keys())?.type !== "spaceUp" || !spaceGesture.pressed) return
    event.preventDefault()
    apply(spaceGesture.up(event.timeStamp))
  }
  const onWheel = (event: WheelEvent) => {
    const s = state()
    if (s.view !== "reading" || s.overlay || Math.abs(event.deltaY) < 0.5) return
    // Embedded, the wheel belongs to the page unless a word is on its way.
    if (props.embedded && !playing()) return
    event.preventDefault()
    controller.nudgeWpm(event.deltaY < 0 ? 5 : -5)
    showDial(SHOW_MS)
  }
  const onBlur = () => {
    if (spaceGesture.pressed) apply(spaceGesture.cancel())
  }

  // Embedded, keys reach the reader only once it has been clicked or tabbed
  // into, so the hint names the key only then.
  const [focused, setFocused] = createSignal(root.contains(root.ownerDocument.activeElement))
  const onFocusIn = () => setFocused(true)
  const onFocusOut = (event: FocusEvent) => setFocused(event.relatedTarget instanceof Node && root.contains(event.relatedTarget))
  root.addEventListener("focusin", onFocusIn)
  root.addEventListener("focusout", onFocusOut)
  onCleanup(() => {
    root.removeEventListener("focusin", onFocusIn)
    root.removeEventListener("focusout", onFocusOut)
  })
  root.addEventListener("keydown", onKeyDown)
  root.addEventListener("keyup", onKeyUp)
  root.addEventListener("wheel", onWheel, { passive: false })
  win?.addEventListener("blur", onBlur)
  onCleanup(() => {
    root.removeEventListener("keydown", onKeyDown)
    root.removeEventListener("keyup", onKeyUp)
    root.removeEventListener("wheel", onWheel)
    win?.removeEventListener("blur", onBlur)
  })

  // The reading surface: press and hold, tap to latch, drag for speed and sentences.
  const onSurfaceDown = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return
    setTouch(e.pointerType !== "mouse")
    // Not every browser focuses a button on a press; embedded, nothing else has put focus here.
    if (props.embedded) surface?.focus({ preventScroll: true })
    try {
      surface?.setPointerCapture(e.pointerId)
    } catch {}
    apply(gesture.down(e.clientX, e.clientY, e.timeStamp, playing(), frame().wpm))
  }
  const onSurfaceMove = (e: PointerEvent) => {
    if (gesture.pressed && e.isPrimary) apply(gesture.move(e.clientX, e.clientY))
  }
  const onSurfaceUp = (e: PointerEvent) => {
    if (!gesture.pressed || !e.isPrimary) return
    const vertical = gesture.axis === "vertical"
    apply(gesture.up(e.timeStamp))
    if (vertical) hideDial()
  }
  const onSurfaceCancel = () => {
    if (gesture.pressed) apply(gesture.cancel())
    hideDial()
  }
  /** Activation without a pointer (assistive technology): start or stop. */
  const onSurfaceClick = (e: MouseEvent) => {
    if (e.detail === 0) controller.act({ type: "toggle" })
  }

  const surfaceLabel = () =>
    touch()
      ? `Hold to read${props.prefs().readingControl === "holdOrTap" ? ", or tap to keep reading" : ""}. ${props.embedded ? "Drag sideways" : "Drag up or down to change speed, sideways"} to move by sentence.`
      : `Hold ${bindingLabel(keys().read)} or the mouse button to read. Scroll or use ${bindingLabel(keys().faster)} and ${bindingLabel(keys().slower)} to change speed.`

  return (
    <>
      <Switch>
        <Match when={state().view === "ready"}>
          <CaptureCard doc={props.doc} controller={controller} state={state()} touch={touch()} prefs={props.prefs()} onClose={close} />
        </Match>
        <Match when={state().view === "finished"}>
          <EndOfItem doc={props.doc} controller={controller} state={state()} onClose={close} />
        </Match>
        <Match when={state().view === "reading"}>
          <div class="cr-screen">
            <button
              type="button"
              class="cr-surface"
              ref={surface}
              aria-label={surfaceLabel()}
              onPointerDown={onSurfaceDown}
              onPointerMove={onSurfaceMove}
              onPointerUp={onSurfaceUp}
              onPointerCancel={onSurfaceCancel}
              onLostPointerCapture={() => {
                if (gesture.pressed) onSurfaceCancel()
              }}
              onClick={onSurfaceClick}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Word frame={frame()} width={width()} height={height()} wide={wide()} base={WORD_SIZE_PX[props.prefs().wordSize]} />
              <SentenceText state={state()} wide={wide()} height={height()} floor={hintsTop()} />
              <Hints ref={watchHints} state={state()} touch={touch()} prefs={props.prefs()} closable={controller.closable} needsPress={Boolean(props.embedded) && !focused()} embedded={props.embedded ?? false} />
            </button>
            <div class="cr-top cr-chrome" aria-hidden={playing() ? "true" : undefined}>
              <Show when={controller.closable}>
                <button type="button" class="cr-icon" aria-label="Close reader" onClick={close}>
                  <Icon name="chevronDown" />
                </button>
              </Show>
              <div class="cr-top-text">
                <div class="cr-top-title">{props.doc.title || "Untitled"}</div>
                <Show when={state().position.section !== null && controller.outline.sections[state().position.section!]?.title}>
                  <div class="cr-top-section">{controller.outline.sections[state().position.section!]?.title}</div>
                </Show>
              </div>
              <Show when={!props.embedded}>
                <button type="button" class="cr-icon" aria-label="Settings" ref={settingsButton} onClick={openSettings}>
                  <Icon name="sliders" />
                </button>
              </Show>
            </div>
            <SpeedDial wpm={frame().wpm} shown={dialShown()} wide={wide()} height={height()} side={props.prefs().tapeSide} />
            <SentenceStrip state={state()} shown={stripShown()} wide={wide()} />
            <DocumentMap controller={controller} state={state()} doc={props.doc} wide={wide()} touch={touch()} gesture={gesture} setTouch={setTouch} />
          </div>
        </Match>
      </Switch>
      <Show when={state().overlay}>
        <Overlay onDismiss={closeOverlay}>
          <Show
            when={state().overlay === "settings"}
            fallback={<KeyHelp closable={controller.closable} keys={keys()} control={props.prefs().readingControl} onDone={closeOverlay} />}
          >
            <SettingsPanel prefs={props.prefs} onChange={props.onPrefsChange} onDone={closeOverlay} headingId="cr-settings-h" />
          </Show>
        </Overlay>
      </Show>
      <p class="cr-sr" role="status" aria-live="polite">
        {state().view === "reading" && !state().overlay ? (playing() ? "Reading." : "Paused. The current sentence is shown as text.") : ""}
        {state().view === "finished" ? "Finished." : ""}
      </p>
    </>
  )
}

/** The current word, split where the engine put its pivot, with the pivot on the centre line. */
function Word(props: { frame: Frame; width: number; height: number; wide: boolean; base: number }) {
  const size = () => props.base * (props.wide ? 2 : 1)
  // Shrink a word too long for its half of the screen, never below 40%.
  const fitted = () => {
    const f = props.frame
    const longest = Math.max(Array.from(f.before).length, Array.from(f.after).length, 1)
    const half = props.width / 2 - (props.wide ? 72 : 48)
    const fit = (half - 0.3 * size()) / (longest * 0.6 * size())
    return size() * Math.max(0.4, Math.min(1, fit))
  }
  const kind = () => (props.frame.is_marker ? " cr-marker" : props.frame.block_kind === "heading" ? " cr-heading" : "")
  const tick = () => (size() >= 60 ? 14 : 10)
  // Ticks sit just clear of ascenders and descenders, as in the design: 46 px at 40 px, 78 px at 80 px.
  const gap = () => size() * (props.wide ? 0.975 : 1.15)
  return (
    <>
      <span class="cr-tick" aria-hidden="true" style={{ top: `calc(50% - ${gap() + tick()}px)`, height: `${tick()}px` }} />
      <span class="cr-tick" aria-hidden="true" style={{ top: `calc(50% + ${gap()}px)`, height: `${tick()}px` }} />
      <span
        class={`cr-word${kind()}`}
        aria-hidden="true"
        data-index={props.frame.index}
        style={{ top: `calc(50% - ${size() * 0.75}px)`, height: `${size() * 1.5}px`, "font-size": `${fitted()}px`, "line-height": `${size() * 1.5}px` }}
      >
        <span class="cr-before">{props.frame.before}</span>
        <span class="cr-pivot">{props.frame.pivot}</span>
        <span class="cr-after">{props.frame.after}</span>
      </span>
    </>
  )
}

/** The sentence around the current word, from the engine: the word in ink, the rest muted. */
/** Space kept clear between the sentence and the hints below it, px. */
const SENTENCE_GAP = 14

function SentenceText(props: { state: ReaderState; wide: boolean; height: number; floor: number | undefined }) {
  const s = () => props.state.sentence
  const code = () => props.state.frame.is_marker || props.state.frame.block_kind === "code" || props.state.frame.block_kind === "table"
  const top = () => props.height / 2 + (props.wide ? 112 : 80)
  const lineHeight = () => (props.wide ? 28 : 23)
  // The sentence ends above the hints; until they are measured, above where they usually sit.
  const room = () => Math.max(0, (props.floor !== undefined ? props.floor - SENTENCE_GAP : props.height - (props.wide ? 150 : 170)) - top())
  // Whole lines only, so no line is cut through.
  const lines = () => Math.floor(room() / lineHeight())
  let box: HTMLParagraphElement | undefined
  // A sentence longer than its room is scrolled so that the line with the current word is shown.
  createEffect(() => {
    const visible = lines()
    props.state.frame.index
    if (!s() || visible < 1) return
    queueMicrotask(() => {
      const current = box?.querySelector<HTMLElement>(".cr-current")
      if (!box || !current) return
      const line = Math.floor(current.offsetTop / lineHeight())
      const first = Math.max(0, line - Math.floor((visible - 1) / 2))
      const last = Math.max(0, Math.round(box.scrollHeight / lineHeight()) - visible)
      box.scrollTop = Math.min(first, last) * lineHeight()
    })
  })
  return (
    <Show when={s() && lines() >= 1}>
      <p
        ref={box}
        class={`cr-sentence cr-chrome${code() ? " cr-code" : ""}`}
        style={{ top: `${top()}px`, "max-height": `${lines() * lineHeight()}px` }}
      >
        {s()!.before}
        <span class="cr-current">{s()!.token}</span>
        {s()!.after}
      </p>
    </Show>
  )
}

function Keycap(props: { binding: KeyBinding }) {
  return <span class="cr-keycap">{bindingLabel(props.binding)}</span>
}

function Hints(props: {
  ref?: (el: HTMLDivElement) => void
  state: ReaderState
  touch: boolean
  prefs: Preferences
  closable: boolean
  embedded: boolean
  /** Keys do not reach the reader yet, so the hint points at the mouse. */
  needsPress: boolean
}) {
  const line = () => speedLine(props.state.frame.wpm, props.state.remainingMs)
  const touchHint = () => {
    switch (props.prefs.readingControl) {
      case "holdOrTap":
        return "Hold to read, or tap to keep going"
      case "hold":
        return "Hold to read"
    }
  }
  const keys = () => props.prefs.keys
  return (
    <div class="cr-hints cr-chrome" aria-hidden="true" ref={props.ref}>
      <Show
        when={!props.touch}
        fallback={
          <>
            <div class="cr-hint-main">{touchHint()}</div>
            <div class="cr-hint-sub">{props.embedded ? "Drag sideways by sentence" : "Drag up or down for speed, sideways by sentence"}</div>
          </>
        }
      >
        <div class="cr-hint-main">
          <Show when={!props.needsPress} fallback="Hold the mouse button here to read">
            Hold <Keycap binding={keys().read} /> to read
          </Show>
          <Show when={props.prefs.readingControl === "holdOrTap"}>
            <span>or tap to keep going</span>
          </Show>
        </div>
        <div class="cr-hint-sub">
          <span>{props.embedded ? "While reading, scroll up for faster, down for slower" : "Scroll up for faster, down for slower"}</span>
          <span>
            <Keycap binding={keys().prevSentence} />
            <Keycap binding={keys().nextSentence} /> sentence
          </span>
          <Show when={props.closable}>
            <span>
              <Keycap binding={keys().close} /> leave
            </span>
          </Show>
          <span>
            <Keycap binding={keys().help} /> keys
          </span>
        </div>
      </Show>
      <div class="cr-speed-line">{line()}</div>
    </div>
  )
}

function SpeedDial(props: { wpm: number; shown: boolean; wide: boolean; height: number; side: "left" | "right" }) {
  const scale = new SpeedScale()
  const ticks = scale.ticks
  const dialHeight = () => (props.wide ? 300 : Math.min(320, props.height * 0.38))
  const row = () => dialHeight() / ticks.length
  const major = () => (props.wide ? 22 : 18)
  const markerY = () => row() / 2 + scale.fraction(props.wpm) * (dialHeight() - row())
  const position = (): JSX.CSSProperties => {
    const edge = props.side === "right" ? { right: props.wide ? "74px" : "52px" } : { left: props.wide ? "10px" : "0" }
    const top = props.wide ? `${props.height - 72 - dialHeight()}px` : `${props.height / 2 + 58}px`
    return { ...edge, top, height: `${dialHeight()}px` }
  }
  return (
    <div class="cr-dial" data-side={props.side} data-shown={props.shown ? "" : undefined} style={position()} aria-hidden="true">
      <div class="cr-dial-ticks">
        <For each={ticks}>
          {(t) => (
            <span>
              <span style={{ width: `${t.major ? major() : major() / 2}px`, height: `${t.major ? 2 : 1}px`, background: t.major ? "var(--cr-ink)" : "var(--cr-mute)" }} />
            </span>
          )}
        </For>
      </div>
      <div class="cr-dial-end" style={{ top: "-20px" }}>
        {scale.max}
      </div>
      <div class="cr-dial-end" style={{ bottom: "-20px" }}>
        {scale.min}
      </div>
      <div class="cr-dial-marker" style={{ top: `${markerY()}px` }}>
        <span style={{ width: `${major() * 2}px`, height: props.wide ? "4px" : "3px" }} />
        <span class="cr-dial-value">
          <b style={{ "font-size": props.wide ? "34px" : "28px" }}>{props.wpm}</b>
          <span>wpm</span>
        </span>
      </div>
    </div>
  )
}

/** Which sentence of the block this is, and a bar per sentence sized by its words. */
function SentenceStrip(props: { state: ReaderState; shown: boolean; wide: boolean }) {
  const s = () => props.state.sentence
  return (
    <div class="cr-strip" data-shown={props.shown ? "" : undefined} aria-hidden="true">
      <Show when={s()}>
        {(sentence) => {
          const total = () => Math.max(1, sentence().words.reduce((a, b) => a + b, 0))
          const current = () => sentence().index_in_block
          const width = () => (props.wide ? 280 : 260)
          return (
            <>
              <div class="cr-strip-label">
                Sentence {current() + 1} of {sentence().words.length}
              </div>
              <div class="cr-strip-bars">
                <For each={sentence().words}>
                  {(words, i) => (
                    <span
                      style={{
                        width: `${Math.max(2, Math.round((words / total()) * width()))}px`,
                        height: `${i() === current() ? 3 : 2}px`,
                        background: i() === current() ? "var(--cr-accent)" : i() < current() ? "var(--cr-faint)" : "var(--cr-mute)",
                      }}
                    />
                  )}
                </For>
              </div>
            </>
          )
        }}
      </Show>
    </div>
  )
}

/**
 * The document map down the right edge: one row per engine tick, read
 * marks faint, headings in ink. Point at it (or drag on touch) to see the
 * section; click or drag to go there.
 */
function DocumentMap(props: {
  controller: ReaderController
  state: ReaderState
  doc: Document
  wide: boolean
  touch: boolean
  gesture: ReadingGesture
  setTouch: (touch: boolean) => void
}) {
  const controller = props.controller
  const ticks = controller.ticks
  const n = Math.max(1, ticks.length)
  const [hover, setHover] = createSignal<number | undefined>()
  const [scrub, setScrub] = createSignal<number | undefined>()
  let el: HTMLDivElement | undefined
  const current = () => props.state.position.tick
  const style = () => (props.wide ? { current: [54, 4], heading: 36, min: 8, max: 22 } : { current: [34, 3], heading: 22, min: 5, max: 14 })
  const tickAt = (clientY: number): number | undefined => {
    if (!el) return undefined
    const r = el.getBoundingClientRect()
    if (r.height <= 0) return undefined
    const f = Math.min(Math.max((clientY - r.top) / r.height, 0), 0.999_999)
    return Math.floor(f * ticks.length)
  }
  const color = (i: number) => {
    const c = current()
    if (c === null) return "var(--cr-faint)"
    if (i < c) return "var(--cr-faint)"
    return ticks[i]?.heading ? "var(--cr-ink)" : "var(--cr-mute)"
  }
  const scrubTo = (t: number | undefined) => {
    if (t === undefined || t === scrub()) return
    setScrub(t)
    controller.seekTick(t)
  }
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary) return
    e.preventDefault()
    const t = tickAt(e.clientY)
    if (e.pointerType === "mouse") {
      props.setTouch(false)
      if (t !== undefined) controller.seekTick(t)
      return
    }
    props.setTouch(true)
    try {
      el?.setPointerCapture(e.pointerId)
    } catch {}
    if (props.gesture.latched) props.gesture.reset()
    controller.pause()
    scrubTo(t)
  }
  const onMove = (e: PointerEvent) => {
    if (scrub() !== undefined) scrubTo(tickAt(e.clientY))
    else if (e.pointerType === "mouse") setHover(tickAt(e.clientY))
  }
  const endScrub = () => setScrub(undefined)
  const section = () => props.state.position.section
  const percent = () => Math.round(Math.min(1, props.state.frame.progress) * 100)
  const valueText = () => {
    const s = section()
    const title = s !== null ? controller.outline.sections[s]?.title : undefined
    const left = s !== null ? controller.sectionRemainingMs(s) : undefined
    const parts = [title, `${percent()} percent`]
    if (left !== undefined && left > 0) parts.push(`${minutes(left)} min left in this part`)
    return parts.filter(Boolean).join(", ")
  }
  const onKey = (e: KeyboardEvent) => {
    const s = section() ?? 0
    const last = controller.outline.sections.length - 1
    let to: number | undefined
    if (e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "PageUp") to = Math.max(0, s - 1)
    else if (e.key === "ArrowUp" || e.key === "ArrowRight" || e.key === "PageDown") to = Math.min(last, s + 1)
    else if (e.key === "Home") to = 0
    else if (e.key === "End") to = last
    if (to === undefined) return
    e.preventDefault()
    e.stopPropagation()
    controller.seekSection(to)
  }
  const bubble = () => {
    const s = scrub()
    if (s !== undefined) return { tick: s, pct: percent() }
    const h = hover()
    if (h !== undefined) return { tick: h, pct: controller.tickPercent(h) }
    return undefined
  }
  return (
    <>
      <Show when={bubble()}>
        {(b) => (
          <div
            class="cr-bubble"
            aria-hidden="true"
            style={{ top: `calc(${props.wide ? 56 : 64}px + (100% - ${props.wide ? 112 : 108}px) * ${(b().tick + 0.5) / n})` }}
          >
            <span>{controller.sectionTitle(b().tick, props.doc.title || "Untitled")}</span>
            <span>{b().pct}%</span>
          </div>
        )}
      </Show>
      <div
        class="cr-map"
        ref={el}
        role="slider"
        tabIndex={0}
        aria-label={props.touch ? "Document map. Drag to move through the document." : "Document map. Point to see a section, click to go there."}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent()}
        aria-valuetext={valueText()}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={endScrub}
        onPointerCancel={endScrub}
        onPointerLeave={() => setHover(undefined)}
        onKeyDown={onKey}
      >
        <div class="cr-map-rows" aria-hidden="true">
          <For each={ticks}>
            {(t, i) => {
              const w = () => (t.heading ? style().heading : style().min + (style().max - style().min) * (t.weight / 1000))
              return (
                <span>
                  <span style={{ width: `${w()}px`, height: `${t.heading ? 2 : 1}px`, background: i() === current() ? "transparent" : color(i()) }} />
                </span>
              )
            }}
          </For>
        </div>
        <Show when={current() !== null}>
          <span
            class="cr-map-current"
            aria-hidden="true"
            style={{ top: `${((current()! + 0.5) / n) * 100}%`, width: `${style().current[0]}px`, height: `${style().current[1]}px` }}
          />
        </Show>
      </div>
    </>
  )
}

function captureNote(touch: boolean, prefs: Preferences): string {
  const tap = prefs.readingControl === "holdOrTap"
  if (touch) return tap ? "Then hold the word to read, or tap to keep going." : "Then hold the word to read."
  const read = bindingLabel(prefs.keys.read)
  return tap ? `Then hold ${read} to read, or tap it to keep going.` : `Then hold ${read} to read.`
}

function CaptureCard(props: {
  doc: Document
  controller: ReaderController
  state: ReaderState
  touch: boolean
  prefs: Preferences
  onClose: () => void
}) {
  const controller = props.controller
  const omitted = notRead(controller.session.omitted())
  const warn = warnings(props.doc).join(" ")
  const site = siteLabel(props.doc)
  const sections = sectionsLabel(controller.outline)
  let readNow: HTMLButtonElement | undefined
  onMount(() => queueMicrotask(() => readNow?.focus({ preventScroll: true })))
  return (
    <div class="cr-capture">
      <section class="cr-card" aria-labelledby="cr-card-title">
        <Wordmark />
        <div class="cr-card-head">
          <h1 class="cr-title" id="cr-card-title">
            {props.doc.title || "Untitled"}
          </h1>
          <Show when={site}>
            <p class="cr-byline">{site}</p>
          </Show>
        </div>
        <div class="cr-shape">
          <Barcode controller={controller} height={30} />
          <div class="cr-facts">
            <span>
              {fmt.count(controller.session.wordCount)} words{sections ? ` · ${sections}` : ""}
            </span>
            <span>
              {minutes(props.state.totalMs)} min at {props.state.frame.wpm} wpm
            </span>
          </div>
        </div>
        <Show when={omitted}>
          <p class="cr-not-read">{omitted}</p>
        </Show>
        <Show when={warn}>
          <p class="cr-warn" role="note">
            {warn}
          </p>
        </Show>
        <div class="cr-actions">
          <button type="button" class="cr-primary" ref={readNow} onClick={() => controller.open()}>
            Read now <span class="cr-mono" aria-hidden="true">{bindingLabel(props.prefs.keys.toggle)}</span>
          </button>
          <Show when={controller.closable}>
            <button type="button" class="cr-secondary" onClick={props.onClose}>
              Close <span class="cr-mono" aria-hidden="true">{bindingLabel(props.prefs.keys.close)}</span>
            </button>
          </Show>
        </div>
        <p class="cr-note">
          {captureNote(props.touch, props.prefs)}
          {controller.closable ? ` ${bindingLabel(props.prefs.keys.close)} closes the reader.` : ""}
        </p>
      </section>
    </div>
  )
}

function EndOfItem(props: { doc: Document; controller: ReaderController; state: ReaderState; onClose: () => void }) {
  const controller = props.controller
  let again: HTMLButtonElement | undefined
  onMount(() => queueMicrotask(() => again?.focus({ preventScroll: true })))
  return (
    <div class="cr-end">
      <div class="cr-end-inner">
        <div class="cr-end-head">
          <div class="cr-end-label">Finished</div>
          <h2 class="cr-end-title">{props.doc.title || "Untitled"}</h2>
          <Barcode controller={controller} height={18} done />
          <p class="cr-end-summary">{finishedSummary(controller.session.wordCount, props.state.playedMs, props.state.straight)}</p>
        </div>
        <div class="cr-end-actions">
          <button type="button" class="cr-link" ref={again} onClick={() => controller.act({ type: "restart" })}>
            Read again
          </button>
          <Show when={controller.closable}>
            <button type="button" class="cr-link cr-quiet" onClick={props.onClose}>
              Close
            </button>
          </Show>
        </div>
      </div>
    </div>
  )
}

/** A modal dialog over the reader: focus moves in, Tab stays inside, focus returns on close. */
function Overlay(props: { onDismiss: () => void; children: JSX.Element }) {
  let dialog: HTMLDivElement | undefined
  onMount(() =>
    queueMicrotask(() => {
      const heading = dialog?.querySelector<HTMLElement>("h2")
      ;(heading ?? dialog)?.focus({ preventScroll: true })
    }),
  )
  const trap = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || !dialog) return
    const items = Array.from(dialog.querySelectorAll<HTMLElement>("button, [href], [tabindex]:not([tabindex='-1'])")).filter((x) => !x.hasAttribute("disabled"))
    if (items.length === 0) return
    const first = items[0]!
    const last = items[items.length - 1]!
    const active = dialog.ownerDocument.activeElement
    if (e.shiftKey && (active === first || !dialog.contains(active))) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }
  return (
    <div
      class="cr-overlay"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) props.onDismiss()
      }}
    >
      <div class="cr-dialog" role="dialog" aria-modal="true" aria-labelledby="cr-settings-h" ref={dialog} tabIndex={-1} onKeyDown={trap}>
        {props.children}
      </div>
    </div>
  )
}

function keyRows(keys: KeyBindings, control: Preferences["readingControl"], closable: boolean): Array<readonly [string, string]> {
  const k = (action: keyof KeyBindings) => bindingLabel(keys[action])
  const rows: Array<readonly [string, string]> = [
    [k("read"), control === "holdOrTap" ? "hold to read; tap to keep reading, tap again to stop" : "hold to read"],
    [k("toggle"), "start or stop"],
    [`${k("prevSentence")}  ${k("nextSentence")}`, "previous / next sentence"],
    [`${k("faster")}  ${k("slower")}`, "faster / slower (10 wpm); scrolling changes it by 5"],
    [`${k("prevParagraph")}  ${k("nextParagraph")}`, "previous / next paragraph"],
    [`${k("stepBack")}  ${k("stepForward")}`, "back / forward one word"],
    ["0 – 9", "jump to that tenth"],
    [k("restart"), "restart"],
    [k("help"), "this help"],
  ]
  if (closable) rows.push([k("close"), "close the reader"])
  return rows
}

function KeyHelp(props: { closable: boolean; keys: KeyBindings; control: Preferences["readingControl"]; onDone: () => void }) {
  const rows = () => keyRows(props.keys, props.control, props.closable)
  return (
    <div class="cr-help">
      <h2 id="cr-settings-h" tabIndex={-1}>
        Keys
      </h2>
      <table class="cr-keys">
        <tbody>
          <For each={rows()}>
            {([k, what]) => (
              <tr>
                <th scope="row">{k}</th>
                <td>{what}</td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
      <p class="cr-note">
        Touch: hold the word to read{props.control === "holdOrTap" ? ", tap to keep going" : ""}, drag up or down for speed and sideways by sentence. Drag the map on the right to
        move through the document.
      </p>
      <button type="button" class="cr-primary" onClick={props.onDone}>
        Back to reading
      </button>
    </div>
  )
}
