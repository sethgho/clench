import type { Outline } from "@clench/host/engine-types"

/** Whole minutes for `ms`, rounded to the nearest and never below one for a non-zero time. */
export function minutes(ms: number): number {
  if (!(ms > 0)) return 0
  return Math.max(1, Math.round(ms / 60_000))
}

/** "320 wpm · 39 min left", from the engine's exact remaining time. */
export function speedLine(wpm: number, remainingMs: number): string {
  return `${wpm} wpm · ${minutes(remainingMs)} min left`
}

/** Sections that start at a heading; text before the first heading is not counted. */
export function titledSections(outline: Outline): number {
  return outline.sections.filter((s) => s.title !== null).length
}

/** "9 sections", "1 section", or undefined when the document has no headings. */
export function sectionsLabel(outline: Outline): string | undefined {
  const n = titledSections(outline)
  if (n === 0) return undefined
  return n === 1 ? "1 section" : `${n} sections`
}
