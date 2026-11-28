import { Driver, realClock, WPM_STEP, type Action, type Clock } from "@clench/host"
import type { Context, Frame, Omitted, Outline, Position, SentenceView, Tick, Timing } from "@clench/host/engine-types"

/** The part of the engine's `Session` the reader drives. */
export interface ReaderSession {
  readonly state: "paused" | "playing" | "finished"
  readonly wordCount: number
  readonly totalMs: number
  readonly remainingMs: number
  frame(): Frame
  context(): Context | undefined
  sentence(): SentenceView | undefined
  outline(): Outline
  terrain(maxTicks: number): Tick[]
  position(maxTicks: number): Position
  omitted(): Omitted[]
  advance(ms: number): boolean
  nextChangeIn(): number | undefined
  play(): void
  pause(): void
  toggle(): void
  restart(): void
  step(delta: number): void
  seek(index: number): void
  nextSentence(): void
  prevSentence(): void
  nextParagraph(): void
  prevParagraph(): void
  seekFraction(fraction: number): void
  nudgeWpm(delta: number): void
  setWpm(wpm: number): void
}

/** The capture card, the reader, or the end of the item. */
export type View = "ready" | "reading" | "finished"
/** A dialog over the view; playback is paused while one is open. */
export type Overlay = "help" | "settings"

/** Everything the view draws, as one immutable snapshot. */
export interface ReaderState {
  view: View
  overlay: Overlay | undefined
  frame: Frame
  /** The current word's block; refreshed whenever playback is not running. */
  context: Context | undefined
  /** The sentence around the current word. */
  sentence: SentenceView | undefined
  /** Where the session is in outline terms, with the tick of the reader's map. */
  position: Position
  /** Wall-clock time spent playing in this run, ms. */
  playedMs: number
  /** No jump was made in this run, so an overall rate is meaningful. */
  straight: boolean
  /** Estimated time for the whole script at the current WPM, ms. */
  totalMs: number
  /** Time left at the current WPM, ms. */
  remainingMs: number
}

export interface ControllerOptions {
  clock?: Clock
  /** Called for `q` and Esc; without it they do nothing. */
  onClose?: () => void
  /** Called after any change of words per minute. */
  onWpmChange?: (wpm: number) => void
  /** Ticks in the document map (default 96, as on the Apple app). */
  tickCount?: number
  /** The engine's `readingMs`, for time left in a section. */
  readingMs?: (timing: Timing, wpm: number) => number
}

/** Words-per-minute change for an arrow key, as on the Mac. */
export const KEY_WPM_STEP = 10

/**
 * The reader's state machine. It owns the clock driver, applies actions,
 * tracks the screen (capture card, reading, end of item, help, settings)
 * and straight reads, and publishes snapshots; it never touches the DOM.
 * Every number it publishes comes from the engine.
 */
export class ReaderController {
  readonly outline: Outline
  readonly ticks: Tick[]
  readonly tickCount: number
  private readonly driver: Driver
  private readonly listeners = new Set<(state: ReaderState) => void>()
  private started = false
  private overlay: Overlay | undefined
  private straight = true
  private context: Context | undefined
  private current: ReaderState

  constructor(
    readonly session: ReaderSession,
    private readonly options: ControllerOptions = {},
  ) {
    this.tickCount = options.tickCount ?? 96
    this.outline = session.outline()
    this.ticks = session.terrain(this.tickCount)
    this.context = session.context()
    this.driver = new Driver(session, options.clock ?? realClock, () => this.refresh())
    this.current = this.snapshot()
  }

  get state(): ReaderState {
    return this.current
  }

  get closable(): boolean {
    return Boolean(this.options.onClose)
  }

  subscribe(listener: (state: ReaderState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  dispose(): void {
    this.driver.dispose()
    this.listeners.clear()
  }

  /** Leaves the capture card for the reader, paused. */
  open(): void {
    if (this.started) return
    this.started = true
    this.publish()
  }

  play(): void {
    if (this.overlay) return
    this.started = true
    if (this.session.state === "finished") this.newRun()
    if (this.session.state !== "playing") this.control(() => this.session.play())
    else this.publish()
  }

  /** Pauses without leaving the current screen, e.g. when the page is hidden. */
  pause(): void {
    if (this.session.state === "playing") this.control(() => this.session.pause())
  }

  setWpm(wpm: number): void {
    this.control(() => this.session.setWpm(Math.round(wpm)))
    this.options.onWpmChange?.(this.session.frame().wpm)
  }

  nudgeWpm(delta: number): void {
    this.setWpm(this.session.frame().wpm + delta)
  }

  stepSentence(delta: 1 | -1): void {
    this.jump(() => (delta > 0 ? this.session.nextSentence() : this.session.prevSentence()))
  }

  /** Moves to token `index` of the script. */
  seek(index: number): void {
    this.jump(() => this.session.seek(Math.max(0, Math.floor(index))))
  }

  /** Moves to the start of tick `tick` of the map. */
  seekTick(tick: number): void {
    const t = this.ticks[tick]
    if (t) this.seek(t.token_start)
  }

  /** Moves to the start of section `index`. */
  seekSection(index: number): void {
    const s = this.outline.sections[index]
    if (s) this.seek(s.token_start)
  }

  /** The section title for a map tick, or `fallback` for text before the first heading. */
  sectionTitle(tick: number, fallback: string): string {
    const t = this.ticks[tick]
    const s = t ? this.outline.sections[t.section] : undefined
    return s?.title ?? fallback
  }

  /** How far into the document a tick starts, in whole percent, from the engine's token positions. */
  tickPercent(tick: number): number {
    const t = this.ticks[tick]
    if (!t || this.outline.tokens <= 0) return 0
    return Math.round((t.token_start / this.outline.tokens) * 100)
  }

  /** Time left in section `index` at the current speed: all of a later one, the rest of the current one, none of an earlier one. */
  sectionRemainingMs(index: number): number | undefined {
    const readingMs = this.options.readingMs
    const section = this.outline.sections[index]
    const current = this.current.position.section
    if (!readingMs || !section || current === null) return undefined
    if (index < current) return 0
    const timing = index === current ? this.current.position.section_remaining : section.timing
    return readingMs(timing, this.current.frame.wpm)
  }

  openSettings(): void {
    this.control(() => this.session.pause())
    this.overlay = "settings"
    this.publish()
  }

  closeOverlay(): void {
    if (!this.overlay) return
    this.overlay = undefined
    this.publish()
  }

  act(action: Action): void {
    const session = this.session
    switch (action.type) {
      case "quit":
        this.pause()
        this.options.onClose?.()
        return
      case "suspend":
        return
      case "help":
        if (this.overlay === "help") return this.closeOverlay()
        this.control(() => session.pause())
        this.overlay = "help"
        return this.publish()
      case "close":
        return this.closeOverlay()
    }
    if (this.overlay) return
    const finished = session.state === "finished"
    switch (action.type) {
      case "toggle":
        this.started = true
        if (finished) this.newRun()
        return this.control(() => session.toggle())
      case "restart":
        this.started = true
        this.newRun()
        return this.control(() => {
          session.restart()
          if (finished) session.play()
        })
      case "faster":
      case "slower":
        this.control(() => session.nudgeWpm(action.type === "faster" ? WPM_STEP : -WPM_STEP))
        this.options.onWpmChange?.(session.frame().wpm)
        return
    }
    switch (action.type) {
      case "prevSentence":
        return this.jump(() => session.prevSentence())
      case "nextSentence":
        return this.jump(() => session.nextSentence())
      case "prevParagraph":
        return this.jump(() => session.prevParagraph())
      case "nextParagraph":
        return this.jump(() => session.nextParagraph())
      case "stepBack":
        return this.jump(() => session.step(-1))
      case "stepForward":
        return this.jump(() => session.step(1))
      case "jump":
        return this.jump(() => session.seekFraction(action.tenth / 10))
    }
  }

  /** A move that is not straight reading. */
  private jump(fn: () => void): void {
    if (this.overlay) return
    this.started = true
    this.straight = false
    this.control(fn)
  }

  private control(fn: () => void): void {
    this.driver.control(fn)
  }

  /** Starts a fresh reading run: time and "straight read" tracking begin again. */
  private newRun(): void {
    this.driver.resetPlayed()
    this.straight = true
  }

  private refresh(): void {
    if (this.session.state !== "playing") this.context = this.session.context()
    this.publish()
  }

  private publish(): void {
    this.current = this.snapshot()
    for (const listener of this.listeners) listener(this.current)
  }

  private snapshot(): ReaderState {
    const frame = this.session.frame()
    let view: View = "reading"
    if (!this.started) view = "ready"
    else if (frame.state === "finished") view = "finished"
    return {
      view,
      overlay: this.overlay,
      frame,
      context: this.context,
      sentence: this.session.sentence(),
      position: this.session.position(this.tickCount),
      playedMs: this.driver.playedMs,
      straight: this.straight,
      totalMs: this.session.totalMs,
      remainingMs: this.session.remainingMs,
    }
  }
}
