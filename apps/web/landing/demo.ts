// The landing page's demo is the reader itself, mounted in the page with the
// pitch as its document. It loads when the section comes near the screen.
// Until then, and if it cannot load, the page keeps the still word it was
// served with.
import wasmUrl from "../../../crates/clench-wasm/pkg/clench_bg.wasm?url"
import type { DemoState } from "./mascot"

const TITLE = "Read it yourself, meat bag"
/** The pitch, in the page's own words, with headings so the map has sections. */
const PITCH = `Speed-read any link yourself, one word at a time. Don’t have an AI summarize everything: read the post yourself, meat bag.

## Three moves

Feed it a link, a PDF, a file, a paste. Hold to read. One word, one spot, pivot letter in red. Your eyes stop moving. Let go and it stops. Drag up to go faster. The tape tells you how fast. Your face tells you when to stop.

## It will not

There is no AI anywhere in it, and the engine never alters the author’s words: it splits, times, skips and annotates, but never rewrites, normalizes or summarizes.

The web reader is a static page with no server behind it. Nothing you read is sent anywhere, and it works offline after the first visit.
`
const START_WPM = 480

async function start(host: HTMLElement): Promise<void> {
  const { DEFAULT_PREFERENCES, extract, loadEngine, mount } = await import("@clench/reader-web")
  await loadEngine(wasmUrl)
  const doc = { ...extract(new TextEncoder().encode(PITCH), "text/markdown"), title: TITLE }
  const reader = mount(host, doc, {
    embedded: true,
    autoFocus: false,
    wpm: START_WPM,
    // The band is cream whatever the visitor's system appearance is.
    preferences: { ...DEFAULT_PREFERENCES, appearance: "light" },
  })
  // Past the capture card: the page around it has already said what this is.
  reader.controller.open()
  // The mascot at the top of the page strains along with the reading.
  reader.controller.subscribe((state) => {
    const detail: DemoState = { playing: state.frame.state === "playing", finished: state.view === "finished", wpm: state.frame.wpm }
    window.dispatchEvent(new CustomEvent("clench:demo", { detail }))
  })
  document.getElementById("demo-still")?.remove()
}

const host = document.getElementById("demo")
if (host) {
  const load = () => void start(host).catch(() => {})
  if ("IntersectionObserver" in window) {
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        near.disconnect()
        load()
      },
      { rootMargin: "800px 0px" },
    )
    near.observe(host)
  } else {
    load()
  }
}
