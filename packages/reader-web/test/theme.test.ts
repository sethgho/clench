import { describe, expect, test } from "bun:test"
import { DEFAULT_KEYS } from "../src/bindings"
import { DEFAULT_PREFERENCES, isDark, paletteFor, parsePreferences } from "../src/preferences"
import { contrast, palette, PALETTES, THEME_FAMILIES, themeVars, TOKEN_VARS } from "../src/theme"

describe("theme tokens", () => {
  test("Ember is the design's palette, light and dark", () => {
    expect(PALETTES.ember.light).toEqual({ bg: "#F3F2EE", sheet: "#FFFFFF", ink: "#1B1A18", mute: "#6B6862", faint: "#C9C6BE", accent: "#D02519", onAccent: "#FFFFFF" })
    expect(PALETTES.ember.dark).toEqual({ bg: "#0F0F10", sheet: "#1B1B1D", ink: "#ECEAE5", mute: "#9A978F", faint: "#3A3936", accent: "#FF5442", onAccent: "#0F0F10" })
  })

  test("every family matches the design's accents and backgrounds", () => {
    expect(THEME_FAMILIES).toEqual(["ember", "harbor", "sage", "graphite"])
    expect(PALETTES.harbor.light.accent).toBe("#9A5B00")
    expect(PALETTES.harbor.dark.accent).toBe("#F0A63A")
    expect(PALETTES.sage.light.accent).toBe("#B23A12")
    expect(PALETTES.sage.dark.bg).toBe("#131A15")
    expect(PALETTES.graphite.light.accent).toBe("#0B5FC0")
    expect(PALETTES.graphite.dark.bg).toBe("#111111")
    for (const f of THEME_FAMILIES) {
      expect(palette(f, false)).toBe(PALETTES[f].light)
      expect(palette(f, true)).toBe(PALETTES[f].dark)
      expect(PALETTES[f].light).not.toEqual(PALETTES[f].dark)
      for (const p of [PALETTES[f].light, PALETTES[f].dark]) for (const v of Object.values(p)) expect(v).toMatch(/^#[0-9A-F]{6}$/)
    }
  })

  test("text roles meet WCAG AA (4.5:1) on the background and on sheets", () => {
    for (const f of THEME_FAMILIES) {
      for (const p of [PALETTES[f].light, PALETTES[f].dark]) {
        for (const surface of [p.bg, p.sheet]) {
          expect(contrast(p.ink, surface)).toBeGreaterThanOrEqual(7)
          expect(contrast(p.mute, surface)).toBeGreaterThanOrEqual(4.5)
          expect(contrast(p.accent, surface)).toBeGreaterThanOrEqual(4.5)
        }
        expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(p.bg, p.ink)).toBeGreaterThanOrEqual(7)
      }
    }
  })

  test("contrast is symmetric and spans 1 to 21", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 5)
    expect(contrast("#FFFFFF", "#000000")).toBeCloseTo(21, 5)
    expect(contrast("#777777", "#777777")).toBe(1)
  })

  test("a palette becomes one custom property per role", () => {
    const vars = themeVars(PALETTES.sage.dark)
    expect(Object.keys(vars).sort()).toEqual(Object.values(TOKEN_VARS).sort())
    expect(vars["--cr-accent"]).toBe("#F0794A")
    expect(vars["--cr-on-accent"]).toBe("#131A15")
  })
})

describe("preferences", () => {
  test("defaults match the Apple app", () => {
    expect(DEFAULT_PREFERENCES).toEqual({
      theme: "ember",
      appearance: "system",
      defaultWpm: 320,
      readingControl: "hold",
      wordSize: "medium",
      tapeSide: "left",
      keys: DEFAULT_KEYS,
    })
  })

  test("parsing keeps valid fields, drops invalid ones and clamps the speed", () => {
    expect(parsePreferences({ theme: "harbor", defaultWpm: 450, readingControl: "holdOrTap", bogus: 1 })).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: "harbor",
      defaultWpm: 450,
      readingControl: "holdOrTap",
    })
    expect(parsePreferences({ theme: "neon", appearance: 3, wordSize: "huge", defaultWpm: "fast" })).toEqual({ ...DEFAULT_PREFERENCES })
    expect(parsePreferences({ defaultWpm: 9000 }).defaultWpm).toBe(1500)
    expect(parsePreferences({ defaultWpm: 12.4 }).defaultWpm).toBe(100)
    expect(parsePreferences(null)).toEqual({ ...DEFAULT_PREFERENCES })
    expect(parsePreferences("x")).toEqual({ ...DEFAULT_PREFERENCES })
  })

  test("reads the web reader's earlier preferences", () => {
    expect(parsePreferences({ wpm: 410, theme: "dark" })).toEqual({ ...DEFAULT_PREFERENCES, defaultWpm: 410, appearance: "dark" })
    expect(parsePreferences({ wpm: 300, theme: "auto" })).toEqual({ ...DEFAULT_PREFERENCES, defaultWpm: 300, appearance: "system" })
  })

  test("appearance picks light or dark, following the system only for System", () => {
    expect(isDark({ appearance: "system" }, true)).toBe(true)
    expect(isDark({ appearance: "system" }, false)).toBe(false)
    expect(isDark({ appearance: "light" }, true)).toBe(false)
    expect(isDark({ appearance: "dark" }, false)).toBe(true)
    expect(paletteFor({ appearance: "dark", theme: "sage" }, false)).toBe(PALETTES.sage.dark)
  })
})
