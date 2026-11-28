import { describe, expect, test } from "bun:test"
import { ReadingGesture, SpeedScale } from "../src/gesture"

// The same cases as the Apple app's ReadingGestureTests, with times in ms.
const play = { type: "play" } as const
const pause = { type: "pause" } as const
const wpm = (n: number) => ({ type: "setWpm", wpm: n }) as const
const step = (delta: 1 | -1) => ({ type: "stepSentence", delta }) as const

describe("ReadingGesture", () => {
  test("hold plays and lift pauses", () => {
    const g = new ReadingGesture()
    expect(g.down(100, 400, 0, false, 320)).toEqual([play])
    expect(g.up(1000)).toEqual([pause])
    expect(g.latched).toBe(false)
  })

  test("a quick tap latches and the next tap pauses", () => {
    const g = new ReadingGesture()
    expect(g.down(100, 400, 0, false, 320)).toEqual([play])
    expect(g.up(100)).toEqual([])
    expect(g.latched).toBe(true)
    expect(g.down(100, 400, 2000, true, 320)).toEqual([])
    expect(g.up(2050)).toEqual([pause])
    expect(g.latched).toBe(false)
  })

  test("a slow tap is a hold", () => {
    const g = new ReadingGesture()
    g.down(0, 0, 0, false, 320)
    expect(g.up(300)).toEqual([pause])
  })

  test("vertical drag sets speed, snapped to five", () => {
    const g = new ReadingGesture()
    g.down(100, 400, 0, false, 320)
    expect(g.move(102, 395)).toEqual([])
    expect(g.move(101, 340)).toEqual([wpm(440)])
    expect(g.axis).toBe("vertical")
    expect(g.move(160, 341)).toEqual([wpm(440)])
    expect(g.move(100, 398)).toEqual([wpm(325)])
    expect(g.up(3000)).toEqual([pause])
  })

  test("speed is clamped to the engine range", () => {
    const g = new ReadingGesture()
    g.down(0, 1000, 0, false, 1400)
    expect(g.move(0, 0)).toEqual([wpm(1500)])
    expect(g.move(0, 1250)).toEqual([wpm(900)])
    expect(g.move(0, 9000)).toEqual([wpm(100)])
  })

  test("horizontal drag steps one sentence per 36 px", () => {
    const g = new ReadingGesture()
    g.down(100, 400, 0, false, 320)
    expect(g.move(130, 401)).toEqual([])
    expect(g.axis).toBe("horizontal")
    expect(g.move(137, 400)).toEqual([step(1)])
    expect(g.move(160, 400)).toEqual([])
    expect(g.move(173, 400)).toEqual([step(1)])
    expect(g.move(120, 400)).toEqual([step(-1)])
  })

  test("dragging during a latched read keeps reading", () => {
    const g = new ReadingGesture()
    g.down(0, 0, 0, false, 320)
    g.up(100)
    expect(g.down(0, 0, 1000, true, 320)).toEqual([])
    expect(g.move(0, -50)).toEqual([wpm(420)])
    expect(g.up(2000)).toEqual([])
    expect(g.latched).toBe(true)
  })

  test("a latch ends when reading stopped elsewhere", () => {
    const g = new ReadingGesture()
    g.down(0, 0, 0, false, 320)
    g.up(100)
    expect(g.down(0, 0, 5000, false, 320)).toEqual([play])
    expect(g.up(6000)).toEqual([pause])
  })

  test("hold-only mode never latches", () => {
    const g = new ReadingGesture({ touch: "hold" })
    g.down(0, 0, 0, false, 320)
    expect(g.up(50)).toEqual([pause])
    expect(g.latched).toBe(false)
  })

  test("tap-only mode toggles on tap, and a long press does nothing", () => {
    const g = new ReadingGesture({ touch: "tap" })
    expect(g.down(0, 0, 0, false, 320)).toEqual([])
    expect(g.up(50)).toEqual([play])
    expect(g.down(0, 0, 1000, true, 320)).toEqual([])
    expect(g.up(1050)).toEqual([pause])
    expect(g.down(0, 0, 2000, false, 320)).toEqual([])
    expect(g.up(3000)).toEqual([])
  })

  test("cancel stops reading", () => {
    const g = new ReadingGesture()
    g.down(0, 0, 0, false, 320)
    expect(g.cancel()).toEqual([pause])
    expect(g.cancel()).toEqual([])
    expect(g.up(1000)).toEqual([])
  })

  test("reset forgets the latch", () => {
    const g = new ReadingGesture()
    g.down(0, 0, 0, false, 320)
    g.up(50)
    expect(g.latched).toBe(true)
    g.reset()
    expect(g.latched).toBe(false)
    expect(g.pressed).toBe(false)
    expect(g.down(0, 0, 1000, true, 320)).toEqual([play])
  })

  test("a moving pointer before any press does nothing", () => {
    const g = new ReadingGesture()
    expect(g.move(50, 50)).toEqual([])
    expect(g.up(10)).toEqual([])
  })
})

describe("SpeedScale", () => {
  test("covers the engine range", () => {
    const scale = new SpeedScale()
    const ticks = scale.ticks
    expect(ticks.length).toBe(29)
    expect(ticks[0]).toEqual({ wpm: 1500, major: true })
    expect(ticks[1]).toEqual({ wpm: 1450, major: false })
    expect(ticks.at(-1)).toEqual({ wpm: 100, major: true })
    expect(scale.fraction(1500)).toBe(0)
    expect(scale.fraction(100)).toBe(1)
    expect(scale.fraction(800)).toBe(0.5)
    expect(scale.fraction(5000)).toBe(0)
  })
})
