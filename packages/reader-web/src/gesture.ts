import { WPM_RANGE, type TouchMode } from "./preferences"

/**
 * The reader's touch model, as a pure state machine: feed it touches and
 * apply the effects it returns. It knows nothing about words or timing;
 * those come from the engine. The same model as the Apple app's
 * `ReadingGesture`, with times in milliseconds.
 *
 * - Press and hold plays; lifting pauses.
 * - A quick tap (no drag, under `tapMs`) latches playing; the next tap pauses.
 * - Once the pointer moves `axisLock` px, the drag locks to an axis.
 *   Vertical: speed, `wpmPerPx` per pixel upward, snapped to `wpmStep`.
 *   Horizontal: one sentence per `sentenceStep` px.
 * - A drag during a latched read keeps it playing when lifted.
 */
export interface GestureConfig {
  touch: TouchMode
  tapMs: number
  axisLock: number
  sentenceStep: number
  wpmPerPx: number
  wpmStep: number
  wpmMin: number
  wpmMax: number
}

export const DEFAULT_GESTURE_CONFIG: Readonly<GestureConfig> = {
  touch: "either",
  tapMs: 220,
  axisLock: 10,
  sentenceStep: 36,
  wpmPerPx: 2,
  wpmStep: 5,
  wpmMin: WPM_RANGE.min,
  wpmMax: WPM_RANGE.max,
}

export type Axis = "horizontal" | "vertical"

export type GestureEffect =
  | { type: "play" }
  | { type: "pause" }
  /** Set the speed and show the speed dial. */
  | { type: "setWpm"; wpm: number }
  /** Move by sentences: +1 forward, -1 back. Show the sentence strip. */
  | { type: "stepSentence"; delta: 1 | -1 }

export class ReadingGesture {
  config: GestureConfig
  private _pressed = false
  private _axis: Axis | undefined
  private _latched = false
  private startX = 0
  private startY = 0
  private anchorX = 0
  private startWpm = 0
  private downAt = 0
  private wasLatched = false
  private startedPlaying = false

  constructor(config: Partial<GestureConfig> = {}) {
    this.config = { ...DEFAULT_GESTURE_CONFIG, ...config }
  }

  get pressed(): boolean {
    return this._pressed
  }

  get axis(): Axis | undefined {
    return this._axis
  }

  /** Reading continues after the pointer lifts. */
  get latched(): boolean {
    return this._latched
  }

  /** A pointer came down at (`x`, `y`) at `time` ms. `playing` and `wpm` describe the session now. */
  down(x: number, y: number, time: number, playing: boolean, wpm: number): GestureEffect[] {
    this._pressed = true
    this._axis = undefined
    this.startX = x
    this.startY = y
    this.anchorX = x
    this.startWpm = wpm
    this.downAt = time
    this.wasLatched = this._latched && playing
    if (!playing) this._latched = false
    this.startedPlaying = false
    if (this.wasLatched || this.config.touch === "tap") return []
    this.startedPlaying = true
    return [{ type: "play" }]
  }

  /** The pointer moved to (`x`, `y`); `y` grows downward, as on screen. */
  move(x: number, y: number): GestureEffect[] {
    if (!this._pressed) return []
    const c = this.config
    const dx = x - this.startX
    const dy = this.startY - y
    if (this._axis === undefined) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < c.axisLock) return []
      this._axis = Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical"
    }
    if (this._axis === "vertical") {
      const snapped = roundHalfAway((this.startWpm + dy * c.wpmPerPx) / c.wpmStep) * c.wpmStep
      return [{ type: "setWpm", wpm: Math.min(Math.max(snapped, c.wpmMin), c.wpmMax) }]
    }
    const d = x - this.anchorX
    if (Math.abs(d) < c.sentenceStep) return []
    this.anchorX = x
    return [{ type: "stepSentence", delta: d > 0 ? 1 : -1 }]
  }

  /** The pointer lifted at `time` ms. */
  up(time: number): GestureEffect[] {
    if (!this._pressed) return []
    this._pressed = false
    const tap = this._axis === undefined && time - this.downAt < this.config.tapMs
    if (this.wasLatched) {
      if (this._axis === undefined) {
        this._latched = false
        return [{ type: "pause" }]
      }
      return []
    }
    switch (this.config.touch) {
      case "either":
        if (tap) {
          this._latched = true
          return []
        }
        return this.startedPlaying ? [{ type: "pause" }] : []
      case "tap":
        if (!tap) return []
        this._latched = true
        return [{ type: "play" }]
      case "hold":
        return this.startedPlaying ? [{ type: "pause" }] : []
    }
  }

  /** The system cancelled the pointer: stop reading. */
  cancel(): GestureEffect[] {
    if (!this._pressed) return []
    this._pressed = false
    this._latched = false
    return this.wasLatched || this.startedPlaying ? [{ type: "pause" }] : []
  }

  /** Reading stopped for another reason (finished, a key, the page went away): forget the latch. */
  reset(): void {
    this._pressed = false
    this._latched = false
    this._axis = undefined
  }
}

/** Swift's `rounded()`: halves round away from zero. */
function roundHalfAway(v: number): number {
  return Math.sign(v) * Math.round(Math.abs(v))
}

export interface SpeedTick {
  wpm: number
  major: boolean
}

/**
 * The speed dial's scale: ticks every `step` wpm over the engine's range, a
 * major tick every two steps, and where a speed sits on it.
 */
export class SpeedScale {
  constructor(
    readonly min: number = WPM_RANGE.min,
    readonly max: number = WPM_RANGE.max,
    readonly step: number = 50,
  ) {}

  /** Ticks from fastest (top) to slowest (bottom). */
  get ticks(): SpeedTick[] {
    const out: SpeedTick[] = []
    for (let wpm = this.max; wpm >= this.min; wpm -= this.step) out.push({ wpm, major: wpm % (this.step * 2) === 0 })
    return out
  }

  /** Where `wpm` sits from the top tick (0) to the bottom tick (1). */
  fraction(wpm: number): number {
    const span = this.max - this.min
    if (span <= 0) return 0
    const clamped = Math.min(Math.max(wpm, this.min), this.max)
    return (this.max - clamped) / span
  }
}
