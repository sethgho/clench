/** A colour family, each with a light and a dark palette. */
export type ThemeFamily = "ember" | "harbor" | "sage" | "graphite"

export const THEME_FAMILIES: readonly ThemeFamily[] = ["ember", "harbor", "sage", "graphite"]
export const DEFAULT_THEME: ThemeFamily = "ember"

export const THEME_LABELS: Record<ThemeFamily, string> = {
  ember: "Ember",
  harbor: "Harbor",
  sage: "Sage",
  graphite: "Graphite",
}

/** The colour roles every screen draws with, as `#RRGGBB`. */
export interface Palette {
  /** Screen background. */
  bg: string
  /** Raised surfaces: sheets, panels, cards. */
  sheet: string
  /** Primary text and marks. */
  ink: string
  /** Secondary text and unread marks. */
  mute: string
  /** Hairlines, tick marks already read, disabled marks. */
  faint: string
  /** The pivot letter, the current position, primary buttons. */
  accent: string
  /** Text on an accent fill. */
  onAccent: string
}

/** The same palettes as the Apple app's `ThemeFamily`. */
export const PALETTES: Record<ThemeFamily, { light: Palette; dark: Palette }> = {
  ember: {
    light: { bg: "#F3F2EE", sheet: "#FFFFFF", ink: "#1B1A18", mute: "#6B6862", faint: "#C9C6BE", accent: "#D02519", onAccent: "#FFFFFF" },
    dark: { bg: "#0F0F10", sheet: "#1B1B1D", ink: "#ECEAE5", mute: "#9A978F", faint: "#3A3936", accent: "#FF5442", onAccent: "#0F0F10" },
  },
  harbor: {
    light: { bg: "#E9ECF2", sheet: "#F6F8FB", ink: "#18202E", mute: "#56607A", faint: "#BCC4D4", accent: "#9A5B00", onAccent: "#FFFFFF" },
    dark: { bg: "#141A26", sheet: "#1D2535", ink: "#DCE1EC", mute: "#8E98AB", faint: "#34405A", accent: "#F0A63A", onAccent: "#141A26" },
  },
  sage: {
    light: { bg: "#E4E9E0", sheet: "#F2F5EF", ink: "#1D2A21", mute: "#566559", faint: "#B5C0B3", accent: "#B23A12", onAccent: "#FFFFFF" },
    dark: { bg: "#131A15", sheet: "#1C261F", ink: "#DCE5DC", mute: "#8FA093", faint: "#2F3D33", accent: "#F0794A", onAccent: "#131A15" },
  },
  graphite: {
    light: { bg: "#F0F0F0", sheet: "#FFFFFF", ink: "#151515", mute: "#636363", faint: "#C6C6C6", accent: "#0B5FC0", onAccent: "#FFFFFF" },
    dark: { bg: "#111111", sheet: "#1C1C1C", ink: "#E8E8E8", mute: "#989898", faint: "#383838", accent: "#62A8FF", onAccent: "#111111" },
  },
}

export function palette(family: ThemeFamily, dark: boolean): Palette {
  const pair = PALETTES[family] ?? PALETTES[DEFAULT_THEME]
  return dark ? pair.dark : pair.light
}

/** Relative luminance (WCAG 2.x) of `#RRGGBB`. */
export function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}

/** WCAG contrast ratio between two colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** CSS custom property names for each role. */
export const TOKEN_VARS: Record<keyof Palette, string> = {
  bg: "--cr-bg",
  sheet: "--cr-sheet",
  ink: "--cr-ink",
  mute: "--cr-mute",
  faint: "--cr-faint",
  accent: "--cr-accent",
  onAccent: "--cr-on-accent",
}

/** A palette as CSS custom properties. */
export function themeVars(p: Palette): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [role, name] of Object.entries(TOKEN_VARS) as Array<[keyof Palette, string]>) out[name] = p[role]
  return out
}

/** Sets a palette on `element` as custom properties, with the matching `color-scheme`. */
export function applyPalette(element: HTMLElement, p: Palette, dark: boolean): void {
  for (const [name, value] of Object.entries(themeVars(p))) element.style.setProperty(name, value)
  element.style.setProperty("color-scheme", dark ? "dark" : "light")
  element.dataset.appearance = dark ? "dark" : "light"
}
