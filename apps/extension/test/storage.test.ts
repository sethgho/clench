import { describe, expect, test } from "bun:test"
import { DEFAULT_PREFERENCES } from "@clench/reader-web/preferences"
import { loadPreferences, PREFERENCES_KEY, savePreferences, type StorageArea } from "../src/storage.ts"

function memory(initial: Record<string, unknown> = {}): StorageArea & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = { ...initial }
  return {
    data,
    get: async (keys) => Object.fromEntries(keys.filter((k) => k in data).map((k) => [k, data[k]])),
    set: async (items) => void Object.assign(data, items),
  }
}

describe("settings in chrome.storage.local", () => {
  test("round-trip", async () => {
    const area = memory()
    const prefs = { ...DEFAULT_PREFERENCES, theme: "graphite" as const, readingControl: "holdOrTap" as const, defaultWpm: 500 }
    await savePreferences(area, prefs)
    expect(area.data[PREFERENCES_KEY]).toEqual(prefs)
    expect(await loadPreferences(area)).toEqual(prefs)
  })

  test("the earlier saved speed becomes the starting speed", async () => {
    expect(await loadPreferences(memory({ wpm: 410 }))).toEqual({ ...DEFAULT_PREFERENCES, defaultWpm: 410 })
  })

  test("missing or failing storage gives the defaults", async () => {
    expect(await loadPreferences(undefined)).toEqual(DEFAULT_PREFERENCES)
    const failing: StorageArea = {
      get: () => Promise.reject(new Error("no")),
      set: () => Promise.reject(new Error("no")),
    }
    expect(await loadPreferences(failing)).toEqual(DEFAULT_PREFERENCES)
    expect(savePreferences(failing, DEFAULT_PREFERENCES)).resolves.toBeUndefined()
    expect(await loadPreferences(memory({ [PREFERENCES_KEY]: "junk" }))).toEqual(DEFAULT_PREFERENCES)
  })
})
