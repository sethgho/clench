// The landing page's demo: the real engine reading the pitch, on a loop.
// Until the engine has loaded, and if it cannot, the page keeps the still
// word it was served with.
import { Driver, realClock } from "@clench/host"
import init, { extract, Session } from "../../../crates/clench-wasm/pkg/clench.js"
import wasmUrl from "../../../crates/clench-wasm/pkg/clench_bg.wasm?url"

const PITCH =
  "Speed-read any link yourself, one word at a time. Don’t have an AI summarize everything: read the post yourself, meat bag. " +
  "There is no AI anywhere in it, and the engine never alters the author’s words: it splits, times, skips and annotates, " +
  "but never rewrites, normalizes or summarizes."
const START_WPM = 480
const WPM_STEP = 60
const WPM_TOP = 900
const WPM_AFTER_TOP = 300
const LOOP_PAUSE_MS = 900

function element<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

async function start(): Promise<void> {
  const before = element("demo-before")
  const pivot = element("demo-pivot")
  const after = element("demo-after")
  const label = element("demo-label")
  const controls = element("demo-controls")
  const toggle = element<HTMLButtonElement>("demo-toggle")
  const faster = element<HTMLButtonElement>("demo-faster")
  const stage = element("demo")

  await init({ module_or_path: wasmUrl })
  const session = new Session(extract(new TextEncoder().encode(PITCH), "text/plain"), { wpm: START_WPM })

  /** Whether the visitor wants it running; reduced motion starts it stopped. */
  let wanted = !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  let onScreen = true
  let looping: ReturnType<typeof setTimeout> | undefined

  const draw = () => {
    const frame = session.frame()
    before.textContent = frame.before
    pivot.textContent = frame.pivot
    after.textContent = frame.after
    const playing = session.state === "playing"
    label.textContent = `this is the whole product, ${playing ? "running at" : "set to"} ${session.wpm} wpm`
    toggle.textContent = wanted ? "Stop" : "Go"
    if (session.state === "finished" && wanted && looping === undefined) {
      looping = setTimeout(() => {
        looping = undefined
        driver.control(() => {
          session.restart()
          sync()
        })
      }, LOOP_PAUSE_MS)
    }
  }
  const driver = new Driver(session, realClock, draw)

  /** Plays only while wanted, on screen and in a visible tab. */
  const sync = () => {
    const should = wanted && onScreen && !document.hidden
    if (should && session.state === "paused") session.play()
    else if (!should && session.state === "playing") session.pause()
  }

  toggle.addEventListener("click", () => {
    wanted = !wanted
    driver.control(() => {
      if (wanted && session.state === "finished") session.restart()
      sync()
    })
  })
  faster.addEventListener("click", () => {
    driver.control(() => session.setWpm(session.wpm >= WPM_TOP ? WPM_AFTER_TOP : session.wpm + WPM_STEP))
  })
  document.addEventListener("visibilitychange", () => driver.control(sync))
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => {
      onScreen = entries.some((entry) => entry.isIntersecting)
      driver.control(sync)
    }).observe(stage)
  }

  controls.hidden = false
  driver.control(sync)
}

void start().catch(() => {})
