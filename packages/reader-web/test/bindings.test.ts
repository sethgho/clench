import { describe, expect, test } from "bun:test"
import { bindingLabel, DEFAULT_KEYS, KEY_ACTIONS, parseKeys, rebind, resetKey, resolveKey, type BrowserKey } from "../src/bindings"
import { ReadingGesture, type GestureEffect } from "../src/gesture"
import { readerKey } from "../src/input"
import { DEFAULT_PREFERENCES, parsePreferences, touchModeFor } from "../src/preferences"

const press = (code: string, extra: Partial<BrowserKey> = {}): BrowserKey => ({
  key: code,
  code,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
})

describe("default bindings", () => {
  test("cover every action once and match the Mac reader's keys", () => {
    expect(KEY_ACTIONS.map(([action]) => String(action)).sort()).toEqual(Object.keys(DEFAULT_KEYS).sort())
    const labels = KEY_ACTIONS.map(([action]) => bindingLabel(DEFAULT_KEYS[action]))
    expect(new Set(labels).size).toBe(labels.length)
    expect(DEFAULT_KEYS.read.code).toBe("Space")
    expect(bindingLabel(DEFAULT_KEYS.faster)).toBe("↑")
    expect(bindingLabel(DEFAULT_KEYS.close)).toBe("Esc")
    expect(bindingLabel(DEFAULT_KEYS.help)).toBe("Shift + /")
  })

  test("resolve to their actions, with the vim keys and q as aliases", () => {
    expect(resolveKey(DEFAULT_KEYS, press("Space"))).toBe("read")
    expect(resolveKey(DEFAULT_KEYS, press("ArrowLeft"))).toBe("prevSentence")
    expect(resolveKey(DEFAULT_KEYS, { ...press("KeyJ"), key: "j" })).toBe("slower")
    expect(resolveKey(DEFAULT_KEYS, { ...press("KeyQ"), key: "q" })).toBe("close")
    expect(resolveKey(DEFAULT_KEYS, { ...press("ArrowRight"), key: "ArrowRight", shiftKey: true })).toBe("nextParagraph")
    expect(resolveKey(DEFAULT_KEYS, { ...press("Digit4"), key: "4" })).toBe("jump")
    expect(resolveKey(DEFAULT_KEYS, press("Space", { metaKey: true }))).toBeUndefined()
  })
})

describe("rebinding", () => {
  test("moves an action to the new key and frees the old one", () => {
    const result = rebind(DEFAULT_KEYS, "read", press("KeyF"))
    if (!result.ok) throw new Error("expected a rebind")
    expect(result.keys.read).toEqual({ code: "KeyF", shift: false, ctrl: false, alt: false, meta: false })
    expect(resolveKey(result.keys, press("KeyF"))).toBe("read")
    expect(resolveKey(result.keys, press("Space"))).toBeUndefined()
    expect(readerKey(press("KeyF"), "down", result.keys)).toEqual({ type: "spaceDown" })
    expect(readerKey(press("KeyF"), "up", result.keys)).toEqual({ type: "spaceUp" })
    expect(readerKey(press("Space"), "down", result.keys)).toBeUndefined()
  })

  test("keeps modifiers, and a modified key is a different key", () => {
    const result = rebind(DEFAULT_KEYS, "restart", press("KeyR", { ctrlKey: true, shiftKey: true }))
    if (!result.ok) throw new Error("expected a rebind")
    expect(bindingLabel(result.keys.restart)).toBe("Ctrl + Shift + R")
    expect(resolveKey(result.keys, press("KeyR", { ctrlKey: true, shiftKey: true }))).toBe("restart")
    expect(resolveKey(result.keys, press("KeyR", { ctrlKey: true }))).toBeUndefined()
  })

  test("refuses a key another action uses", () => {
    expect(rebind(DEFAULT_KEYS, "read", press("ArrowUp"))).toEqual({ ok: false, reason: "conflict", with: "faster" })
  })

  test("refuses a key an action keeps as an alias, until that action is rebound", () => {
    const kKey = { ...press("KeyK"), key: "k" }
    expect(rebind(DEFAULT_KEYS, "read", kKey)).toEqual({ ok: false, reason: "conflict", with: "faster" })
    const moved = rebind(DEFAULT_KEYS, "faster", press("KeyU"))
    if (!moved.ok) throw new Error("expected a rebind")
    expect(rebind(moved.keys, "read", kKey).ok).toBe(true)
  })

  test("refuses the digit keys, bare modifiers and Tab", () => {
    expect(rebind(DEFAULT_KEYS, "read", { ...press("Digit3"), key: "3" })).toEqual({ ok: false, reason: "conflict", with: "jump" })
    expect(rebind(DEFAULT_KEYS, "read", press("ShiftLeft", { shiftKey: true }))).toEqual({ ok: false, reason: "unbindable" })
    expect(rebind(DEFAULT_KEYS, "read", press("Tab"))).toEqual({ ok: false, reason: "unbindable" })
  })

  test("rebinding an action to the key it already has succeeds", () => {
    expect(rebind(DEFAULT_KEYS, "faster", press("ArrowUp")).ok).toBe(true)
  })

  test("resets one action", () => {
    const result = rebind(DEFAULT_KEYS, "close", press("KeyX"))
    if (!result.ok) throw new Error("expected a rebind")
    expect(resetKey(result.keys, "close")).toEqual(DEFAULT_KEYS)
  })
})

describe("stored bindings", () => {
  test("old preferences without keys, or with a reading control, load with the defaults", () => {
    const old = { theme: "harbor", appearance: "dark", defaultWpm: 400, touch: "tap", spaceBar: "toggle", wordSize: "large", tapeSide: "right" }
    expect(parsePreferences(old)).toEqual({
      ...DEFAULT_PREFERENCES,
      theme: "harbor",
      appearance: "dark",
      defaultWpm: 400,
      wordSize: "large",
      tapeSide: "right",
    })
    expect(parsePreferences(old).readingControl).toBe("hold")
    expect(parsePreferences(old).keys).toEqual(DEFAULT_KEYS)
  })

  test("a saved binding survives a round trip through JSON", () => {
    const moved = rebind(DEFAULT_KEYS, "read", press("KeyF"))
    if (!moved.ok) throw new Error("expected a rebind")
    const stored: unknown = JSON.parse(JSON.stringify({ ...DEFAULT_PREFERENCES, keys: moved.keys, readingControl: "holdOrTap" }))
    const loaded = parsePreferences(stored)
    expect(loaded.keys.read.code).toBe("KeyF")
    expect(loaded.keys.faster).toEqual(DEFAULT_KEYS.faster)
    expect(loaded.readingControl).toBe("holdOrTap")
  })

  test("invalid entries fall back one by one", () => {
    const keys = parseKeys({ read: { code: "KeyF", shift: true }, faster: "up", slower: { code: 7 }, close: { code: "Tab" } })
    expect(keys.read).toEqual({ code: "KeyF", shift: true, ctrl: false, alt: false, meta: false })
    expect(keys.faster).toEqual(DEFAULT_KEYS.faster)
    expect(keys.slower).toEqual(DEFAULT_KEYS.slower)
    expect(keys.close).toEqual(DEFAULT_KEYS.close)
    expect(parseKeys(null)).toEqual(DEFAULT_KEYS)
  })

  test("two actions on one stored key reset the whole set", () => {
    const clash = { ...DEFAULT_KEYS, read: { ...DEFAULT_KEYS.faster } }
    expect(parseKeys(clash)).toEqual(DEFAULT_KEYS)
  })
})

describe("reading control", () => {
  const play: GestureEffect = { type: "play" }
  const pause: GestureEffect = { type: "pause" }

  test("hold is the default", () => {
    expect(DEFAULT_PREFERENCES.readingControl).toBe("hold")
    expect(touchModeFor("hold")).toBe("hold")
    expect(touchModeFor("holdOrTap")).toBe("either")
  })

  test("hold: a quick press reads and stops on release, with no latch", () => {
    const g = new ReadingGesture({ touch: touchModeFor("hold") })
    expect(g.down(0, 0, 0, false, 320)).toEqual([play])
    expect(g.up(50)).toEqual([pause])
    expect(g.latched).toBe(false)
  })

  test("holdOrTap: a quick press latches reading and the next tap stops it", () => {
    const g = new ReadingGesture({ touch: touchModeFor("holdOrTap") })
    expect(g.down(0, 0, 0, false, 320)).toEqual([play])
    expect(g.up(50)).toEqual([])
    expect(g.latched).toBe(true)
    expect(g.down(0, 0, 1000, true, 320)).toEqual([])
    expect(g.up(1050)).toEqual([pause])
  })

  test("holdOrTap: a long hold still stops on release", () => {
    const g = new ReadingGesture({ touch: touchModeFor("holdOrTap") })
    g.down(0, 0, 0, false, 320)
    expect(g.up(900)).toEqual([pause])
  })
})
