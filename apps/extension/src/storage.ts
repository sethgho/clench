import { DEFAULT_PREFERENCES, parsePreferences, type Preferences } from "@clench/reader-web/preferences"

/** The part of `chrome.storage.local` the reader uses. */
export interface StorageArea {
  get(keys: string[]): Promise<Record<string, unknown>>
  set(items: Record<string, unknown>): Promise<void>
}

export const PREFERENCES_KEY = "preferences"

/**
 * The saved preferences, or the defaults if storage fails. Earlier versions
 * stored only `wpm`; it becomes the starting speed.
 */
export async function loadPreferences(area: StorageArea | undefined): Promise<Preferences> {
  try {
    const stored = (await area?.get([PREFERENCES_KEY, "wpm"])) ?? {}
    const saved = stored[PREFERENCES_KEY]
    if (saved !== undefined) return parsePreferences(saved)
    return parsePreferences(typeof stored.wpm === "number" ? { defaultWpm: stored.wpm } : {})
  } catch {
    return { ...DEFAULT_PREFERENCES }
  }
}

export async function savePreferences(area: StorageArea | undefined, prefs: Preferences): Promise<void> {
  try {
    await area?.set({ [PREFERENCES_KEY]: prefs })
  } catch {}
}
