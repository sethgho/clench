import { DEFAULT_THEME, THEME_FAMILIES, palette, type Palette, type ThemeFamily } from "./theme"

export type Appearance = "system" | "light" | "dark"
/** How a touch (or a click) on the reader starts and stops reading. */
export type TouchMode = "hold" | "tap" | "either"
export type WordSize = "small" | "medium" | "large"
export type Edge = "left" | "right"
/** What the space bar does: hold to read (a quick tap keeps reading), or start and stop. */
export type SpaceBar = "hold" | "toggle"

/** The reader's settings, the same set as the Apple app's `Preferences`. */
export interface Preferences {
  theme: ThemeFamily
  appearance: Appearance
  /** Words per minute to start at; the engine clamps it. */
  defaultWpm: number
  touch: TouchMode
  wordSize: WordSize
  tapeSide: Edge
  spaceBar: SpaceBar
}

/** The engine's speed range (its `Pacing` defaults). */
export const WPM_RANGE = { min: 100, max: 1500 } as const

export const DEFAULT_PREFERENCES: Readonly<Preferences> = {
  theme: DEFAULT_THEME,
  appearance: "system",
  defaultWpm: 320,
  touch: "either",
  wordSize: "medium",
  tapeSide: "left",
  spaceBar: "hold",
}

export const APPEARANCE_OPTIONS: ReadonlyArray<readonly [Appearance, string]> = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
]
export const TOUCH_OPTIONS: ReadonlyArray<readonly [TouchMode, string]> = [
  ["hold", "Hold"],
  ["tap", "Tap"],
  ["either", "Either"],
]
export const WORD_SIZE_OPTIONS: ReadonlyArray<readonly [WordSize, string]> = [
  ["small", "Small"],
  ["medium", "Medium"],
  ["large", "Large"],
]
export const EDGE_OPTIONS: ReadonlyArray<readonly [Edge, string]> = [
  ["left", "Left edge"],
  ["right", "Right edge"],
]
export const SPACE_BAR_OPTIONS: ReadonlyArray<readonly [SpaceBar, string]> = [
  ["hold", "Hold to read"],
  ["toggle", "Tap to start and stop"],
]

/** CSS pixel size of the reader's word on a phone; wide pointer screens double it. */
export const WORD_SIZE_PX: Record<WordSize, number> = { small: 32, medium: 40, large: 48 }

function pick<T extends string>(value: unknown, options: ReadonlyArray<readonly [T, string]> | readonly T[], fallback: T): T {
  const values = options.map((o) => (typeof o === "string" ? o : o[0]))
  return typeof value === "string" && (values as string[]).includes(value) ? (value as T) : fallback
}

export function clampWpm(wpm: number): number {
  return Math.min(WPM_RANGE.max, Math.max(WPM_RANGE.min, Math.round(wpm)))
}

/**
 * Preferences from stored data of any shape: unknown or invalid fields fall
 * back to their defaults. Also reads the web reader's earlier
 * `{ wpm, theme: "auto" | "light" | "dark" }`.
 */
export function parsePreferences(raw: unknown): Preferences {
  const d = DEFAULT_PREFERENCES
  if (typeof raw !== "object" || raw === null) return { ...d }
  const r = raw as Record<string, unknown>
  const legacyAppearance = r.theme === "auto" ? "system" : r.theme === "light" || r.theme === "dark" ? r.theme : undefined
  const wpm = typeof r.defaultWpm === "number" ? r.defaultWpm : r.wpm
  return {
    theme: pick(r.theme, THEME_FAMILIES, d.theme),
    appearance: pick(r.appearance ?? legacyAppearance, APPEARANCE_OPTIONS, d.appearance),
    defaultWpm: typeof wpm === "number" && Number.isFinite(wpm) ? clampWpm(wpm) : d.defaultWpm,
    touch: pick(r.touch, TOUCH_OPTIONS, d.touch),
    wordSize: pick(r.wordSize, WORD_SIZE_OPTIONS, d.wordSize),
    tapeSide: pick(r.tapeSide, EDGE_OPTIONS, d.tapeSide),
    spaceBar: pick(r.spaceBar, SPACE_BAR_OPTIONS, d.spaceBar),
  }
}

/** Whether to draw dark, given the system's current scheme. */
export function isDark(prefs: Pick<Preferences, "appearance">, systemDark: boolean): boolean {
  switch (prefs.appearance) {
    case "system":
      return systemDark
    case "light":
      return false
    case "dark":
      return true
  }
}

export function paletteFor(prefs: Pick<Preferences, "appearance" | "theme">, systemDark: boolean): Palette {
  return palette(prefs.theme, isDark(prefs, systemDark))
}
