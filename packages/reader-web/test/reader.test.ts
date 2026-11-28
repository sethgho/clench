import { describe, expect, test } from "bun:test"
import { FakeClock } from "@clench/host/fake-clock"
import { readingMs } from "../../../crates/clench-wasm/pkg/clench.js"
import { docFrom, Session } from "../../host/test/engine"
import { minutes, sectionsLabel } from "../src/labels"
import { WPM_RANGE } from "../src/preferences"
import { ReaderController, type ReaderState } from "../src/controller"
import { actionForKey, readerKey } from "../src/input"

const PROSE =
  "The first sentence is short. The second sentence follows it closely.\n\n" +
  "A new paragraph begins here. It has two sentences too.\n\n" +
  "Last paragraph, the end."

function setup(text = PROSE, options: { onClose?: () => void; onWpmChange?: (wpm: number) => void } = {}) {
  const session = new Session(docFrom(text), { wpm: 300 })
  const clock = new FakeClock()
  const controller = new ReaderController(session, { clock, ...options })
  const states: ReaderState[] = []
  controller.subscribe((s) => states.push(s))
  const word = () => {
    const f = controller.state.frame
    return f.before + f.pivot + f.after
  }
  return { session, clock, controller, states, word }
}

const CODES: Record<string, string> = {
  " ": "Space",
  "[": "BracketLeft",
  "]": "BracketRight",
  ",": "Comma",
  ".": "Period",
  "?": "Slash",
}

/** A key event as a browser reports it, on a US layout. */
const key = (k: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) => ({
  key: k,
  code: CODES[k] ?? (/^[a-z]$/.test(k) ? `Key${k.toUpperCase()}` : /^[0-9]$/.test(k) ? `Digit${k}` : k),
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
})

describe("browser keys", () => {
  test("use the terminal reader's map", () => {
    expect(actionForKey(key(" "))).toEqual({ type: "toggle" })
    expect(actionForKey(key("ArrowLeft"))).toEqual({ type: "prevSentence" })
    expect(actionForKey(key("ArrowRight", { shiftKey: true }))).toEqual({ type: "nextParagraph" })
    expect(actionForKey(key("ArrowUp"))).toEqual({ type: "faster" })
    expect(actionForKey(key("j"))).toEqual({ type: "slower" })
    expect(actionForKey(key("]"))).toEqual({ type: "nextParagraph" })
    expect(actionForKey(key(","))).toEqual({ type: "stepBack" })
    expect(actionForKey(key("4"))).toEqual({ type: "jump", tenth: 4 })
    expect(actionForKey(key("?", { shiftKey: true }))).toEqual({ type: "help" })
    expect(actionForKey(key("Escape"))).toEqual({ type: "close" })
    expect(actionForKey(key("q"))).toEqual({ type: "quit" })
  })

  test("leave modified presses and unbound keys to the browser", () => {
    expect(actionForKey(key("c", { ctrlKey: true }))).toBeUndefined()
    expect(actionForKey(key("z", { ctrlKey: true }))).toBeUndefined()
    expect(actionForKey(key("r", { metaKey: true }))).toBeUndefined()
    expect(actionForKey(key("ArrowLeft", { altKey: true }))).toBeUndefined()
    expect(actionForKey(key("Tab"))).toBeUndefined()
    expect(actionForKey(key("Enter"))).toBeUndefined()
  })
})

describe("reader keys", () => {
  test("follow the Mac reader: hold Space, arrows for speed and sentences, Esc to leave", () => {
    expect(readerKey(key(" "), "down")).toEqual({ type: "spaceDown" })
    expect(readerKey({ ...key(" "), repeat: true }, "down")).toEqual({ type: "repeat" })
    expect(readerKey(key(" "), "up")).toEqual({ type: "spaceUp" })
    expect(readerKey(key("ArrowUp"), "up")).toBeUndefined()
    expect(readerKey(key("ArrowUp"), "down")).toEqual({ type: "wpm", delta: 10 })
    expect(readerKey(key("j"), "down")).toEqual({ type: "wpm", delta: -10 })
    expect(readerKey(key("ArrowLeft"), "down")).toEqual({ type: "sentence", delta: -1 })
    expect(readerKey(key("l"), "down")).toEqual({ type: "sentence", delta: 1 })
    expect(readerKey(key("Escape"), "down")).toEqual({ type: "escape" })
    expect(readerKey(key("Enter"), "down")).toEqual({ type: "enter" })
  })

  test("keep the terminal reader's other keys and leave modified presses alone", () => {
    expect(readerKey(key("ArrowRight", { shiftKey: true }), "down")).toEqual({ type: "action", action: { type: "nextParagraph" } })
    expect(readerKey(key("]"), "down")).toEqual({ type: "action", action: { type: "nextParagraph" } })
    expect(readerKey(key("?", { shiftKey: true }), "down")).toEqual({ type: "action", action: { type: "help" } })
    expect(readerKey(key("q"), "down")).toEqual({ type: "escape" })
    expect(readerKey(key("7"), "down")).toEqual({ type: "action", action: { type: "jump", tenth: 7 } })
    expect(readerKey(key(" ", { metaKey: true }), "down")).toBeUndefined()
    expect(readerKey(key("Tab"), "down")).toBeUndefined()
  })
})

describe("ReaderController", () => {
  test("opens on the ready screen, paused; space starts and words advance on the clock", () => {
    const { controller, clock, states, word } = setup()
    expect(controller.state.view).toBe("ready")
    expect(controller.state.frame.state).toBe("paused")
    expect(word()).toBe("The")
    controller.act({ type: "toggle" })
    expect(controller.state.view).toBe("reading")
    expect(controller.state.frame.state).toBe("playing")
    clock.tick(3000)
    expect(controller.state.frame.index).toBeGreaterThan(3)
    expect(states.length).toBeGreaterThan(3)
  })

  test("pausing publishes the paragraph around the current word", () => {
    const { controller, clock } = setup()
    controller.act({ type: "toggle" })
    controller.act({ type: "nextParagraph" })
    clock.tick(700)
    controller.act({ type: "toggle" })
    const ctx = controller.state.context!
    expect(ctx.before + ctx.token + ctx.after).toBe("A new paragraph begins here. It has two sentences too.")
    expect(ctx.token.length).toBeGreaterThan(0)
  })

  test("pause() stops playback without leaving the reading view and is a no-op when paused", () => {
    const { controller, clock } = setup()
    controller.pause()
    expect(controller.state.view).toBe("ready")
    controller.act({ type: "toggle" })
    clock.tick(500)
    controller.pause()
    expect(controller.state.frame.state).toBe("paused")
    expect(controller.state.view).toBe("reading")
    const index = controller.state.frame.index
    clock.tick(5000)
    expect(controller.state.frame.index).toBe(index)
    expect(clock.pending).toBe(0)
  })

  test("a background stall advances one word, not many", () => {
    const { controller, clock } = setup()
    controller.act({ type: "toggle" })
    const index = controller.state.frame.index
    clock.lateness = () => 60_000
    clock.tick(0)
    controller.act({ type: "faster" })
    clock.t += 60_000
    controller.pause()
    expect(controller.state.frame.index - index).toBeLessThanOrEqual(2)
  })

  test("help pauses and blocks other keys until closed", () => {
    const { controller, clock } = setup()
    controller.act({ type: "toggle" })
    clock.tick(400)
    controller.act({ type: "help" })
    expect(controller.state.overlay).toBe("help")
    expect(controller.state.view).toBe("reading")
    expect(controller.state.frame.state).toBe("paused")
    const index = controller.state.frame.index
    controller.act({ type: "nextParagraph" })
    controller.stepSentence(1)
    controller.play()
    expect(controller.state.frame.index).toBe(index)
    expect(controller.state.frame.state).toBe("paused")
    controller.act({ type: "close" })
    expect(controller.state.overlay).toBeUndefined()
  })

  test("speed changes are reported to the host", () => {
    const seen: number[] = []
    const { controller } = setup(PROSE, { onWpmChange: (w) => seen.push(w) })
    controller.act({ type: "faster" })
    controller.act({ type: "slower" })
    controller.act({ type: "slower" })
    controller.setWpm(450)
    expect(seen).toEqual([325, 300, 275, 450])
    expect(controller.state.view).toBe("ready")
  })

  test("q closes through the host and pauses first", () => {
    let closed = 0
    const { controller, clock } = setup(PROSE, { onClose: () => closed++ })
    controller.act({ type: "toggle" })
    clock.tick(300)
    controller.act({ type: "quit" })
    expect(closed).toBe(1)
    expect(controller.state.frame.state).toBe("paused")
  })

  test("finished after a straight read reports a rate; a jump makes it a non-straight run; restart begins a fresh one", () => {
    const { controller, clock } = setup("Just a few words to read.")
    controller.act({ type: "toggle" })
    clock.runUntilIdle()
    expect(controller.state.view).toBe("finished")
    expect(controller.state.straight).toBe(true)
    expect(controller.state.playedMs).toBeGreaterThan(0)
    controller.act({ type: "restart" })
    expect(controller.state.frame.state).toBe("playing")
    controller.act({ type: "stepForward" })
    clock.runUntilIdle()
    expect(controller.state.view).toBe("finished")
    expect(controller.state.straight).toBe(false)
    controller.act({ type: "toggle" })
    expect(controller.state.straight).toBe(true)
    expect(controller.state.frame.index).toBe(0)
  })

  test("dispose cancels the timer", () => {
    const { controller, clock } = setup()
    controller.act({ type: "toggle" })
    controller.dispose()
    expect(clock.pending).toBe(0)
  })

  test("Read now leaves the capture card paused; play and pause drive the session", () => {
    const { controller, clock } = setup()
    controller.open()
    expect(controller.state.view).toBe("reading")
    expect(controller.state.frame.state).toBe("paused")
    controller.play()
    clock.tick(1000)
    expect(controller.state.frame.state).toBe("playing")
    expect(controller.state.frame.index).toBeGreaterThan(0)
    controller.pause()
    expect(controller.state.frame.state).toBe("paused")
    expect(controller.state.straight).toBe(true)
  })

  test("the settings overlay pauses and blocks moves until closed", () => {
    const { controller, clock } = setup()
    controller.play()
    clock.tick(500)
    controller.openSettings()
    expect(controller.state.overlay).toBe("settings")
    expect(controller.state.frame.state).toBe("paused")
    controller.closeOverlay()
    expect(controller.state.overlay).toBeUndefined()
  })

  test("speed is clamped to the engine's range", () => {
    const { controller } = setup()
    controller.setWpm(5000)
    expect(controller.state.frame.wpm).toBe(WPM_RANGE.max)
    controller.setWpm(10)
    expect(controller.state.frame.wpm).toBe(WPM_RANGE.min)
    controller.nudgeWpm(10)
    expect(controller.state.frame.wpm).toBe(WPM_RANGE.min + 10)
  })
})

const ARTICLE = [
  "# Clocks",
  "Intro words come first here. They set the scene.",
  "## Quartz",
  "A crystal vibrates at a steady rate. Engineers count it. Then they count seconds.",
  "## Atoms",
  "Atomic clocks are better still. They drift very little.",
].join("\n\n")

describe("map, sentence and position from the engine", () => {
  const make = () => {
    const session = new Session(docFrom(ARTICLE, "text/markdown"), { wpm: 300 })
    const clock = new FakeClock()
    const controller = new ReaderController(session, { clock, tickCount: 96, readingMs })
    return { session, clock, controller }
  }

  test("the outline and terrain are the engine's, fixed for the session", () => {
    const { controller, session } = make()
    expect(controller.outline).toEqual(session.outline())
    expect(controller.ticks).toEqual(session.terrain(96))
    expect(sectionsLabel(controller.outline)).toBe("3 sections")
    expect(controller.state.position).toEqual(session.position(96))
  })

  test("seeking a tick moves to its first token and reports its section and percent", () => {
    const { controller } = make()
    const t = controller.ticks.findIndex((x) => x.heading && x.token_start > 0)
    expect(t).toBeGreaterThan(0)
    controller.seekTick(t)
    expect(controller.state.frame.index).toBe(controller.ticks[t]!.token_start)
    expect(controller.state.position.tick).toBe(t)
    expect(controller.state.straight).toBe(false)
    expect(controller.sectionTitle(t, "x")).toBe(controller.outline.sections[controller.ticks[t]!.section]!.title!)
    expect(controller.tickPercent(t)).toBe(Math.round((controller.ticks[t]!.token_start / controller.outline.tokens) * 100))
  })

  test("sentence steps follow the engine's sentence view", () => {
    const { controller } = make()
    controller.seekSection(1)
    controller.stepSentence(1)
    const first = controller.state.sentence!
    expect(first.token.length).toBeGreaterThan(0)
    controller.stepSentence(1)
    expect(controller.state.sentence!.index_in_block).toBe(first.index_in_block + 1)
    expect(controller.state.sentence!.words.length).toBe(first.words.length)
  })

  test("time left in a section comes from readingMs: none behind, all ahead, the rest of the current one", () => {
    const { controller } = make()
    controller.seekSection(1)
    const current = controller.state.position.section!
    expect(controller.sectionRemainingMs(current - 1)).toBe(0)
    const later = controller.outline.sections[current + 1]!
    expect(controller.sectionRemainingMs(current + 1)).toBe(readingMs(later.timing, controller.state.frame.wpm))
    expect(controller.sectionRemainingMs(current)).toBe(readingMs(controller.state.position.section_remaining, controller.state.frame.wpm))
    expect(minutes(controller.state.remainingMs)).toBeGreaterThanOrEqual(1)
  })
})
