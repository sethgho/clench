// Picks the mascot's level (see mascot.css). At rest it is the drawing as it
// is, and dozes off if nothing happens. It tenses when the pointer comes
// near, strains harder the longer it is pressed, and matches the speed of the
// demo reader while that is reading. After a press or a finished read it is
// spent for a moment.

/** What the demo reader is doing; demo.ts sends this as a "clench:demo" event. */
export interface DemoState {
  playing: boolean
  finished: boolean
  wpm: number
}

type Level = "0" | "1" | "2" | "3" | "4" | "5" | "spent"

const DOZE_AFTER_MS = 25_000
const MELTDOWN_AFTER_MS = 900
const SPENT_FOR_MS = 2400

/** The strain of reading at `wpm`. */
export function levelForSpeed(wpm: number): Level {
  if (wpm < 400) return "1"
  if (wpm < 700) return "3"
  if (wpm < 1000) return "4"
  return "5"
}

function start(host: HTMLElement, rig: HTMLElement): void {
  let shown: Level = "2"
  let pops = 0
  let hovering = false
  let pressedAt: number | undefined
  let spentUntil = 0
  let dozing = false
  let demo: DemoState = { playing: false, finished: false, wpm: 0 }
  let recheck: ReturnType<typeof setTimeout> | undefined
  let doze: ReturnType<typeof setTimeout> | undefined

  const wanted = (now: number): Level => {
    if (pressedAt !== undefined) return now - pressedAt >= MELTDOWN_AFTER_MS ? "5" : "4"
    if (now < spentUntil) return "spent"
    if (demo.playing) return levelForSpeed(demo.wpm)
    if (hovering) return "3"
    return dozing ? "0" : "2"
  }

  /** Shows the level that is wanted now and comes back when time alone will change it. */
  const update = () => {
    clearTimeout(recheck)
    const now = performance.now()
    const level = wanted(now)
    if (level !== shown) {
      shown = level
      // Two names for one pop, so that changing the class starts it again.
      rig.className = `rig lvl-${level} pop-${pops++ % 2 ? "a" : "b"}`
    }
    if (pressedAt !== undefined && level === "4") recheck = setTimeout(update, MELTDOWN_AFTER_MS - (now - pressedAt))
    else if (level === "spent") recheck = setTimeout(update, spentUntil - now)
  }

  /** Something happened: wake up, and start waiting to doze off again. */
  const stir = () => {
    dozing = false
    clearTimeout(doze)
    doze = setTimeout(() => {
      dozing = true
      update()
    }, DOZE_AFTER_MS)
  }

  const release = () => {
    if (pressedAt === undefined) return
    pressedAt = undefined
    spentUntil = performance.now() + SPENT_FOR_MS
    update()
  }

  host.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return
    hovering = true
    stir()
    update()
  })
  host.addEventListener("pointerleave", () => {
    hovering = false
    release()
    update()
  })
  host.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return
    pressedAt = performance.now()
    spentUntil = 0
    stir()
    update()
  })
  host.addEventListener("pointerup", release)
  host.addEventListener("pointercancel", release)
  host.addEventListener("contextmenu", (event) => event.preventDefault())

  window.addEventListener("clench:demo", (event) => {
    const next = (event as CustomEvent<DemoState>).detail
    if (next.finished && !demo.finished) spentUntil = performance.now() + SPENT_FOR_MS
    demo = next
    stir()
    update()
  })

  stir()
}

const host = document.getElementById("mascot")
const rig = host?.querySelector<HTMLElement>(".rig")
if (host && rig) start(host, rig)
