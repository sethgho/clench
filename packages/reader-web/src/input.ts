import { actionFor, type Action } from "@clench/host"
import { DEFAULT_KEYS, resolveKey, type BrowserKey, type KeyBindings } from "./bindings"
import { KEY_WPM_STEP } from "./controller"

export type { BrowserKey }

const NAMES: Record<string, string> = {
  " ": "space",
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  Escape: "escape",
}

/**
 * The reader action for a browser key press, using the terminal reader's key
 * map. Presses with ctrl, meta or alt are left to the browser (copy, reload,
 * tab switching), so there is no ctrl-c quit or ctrl-z suspend here.
 */
export function actionForKey(event: BrowserKey): Action | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined
  const name = NAMES[event.key] ?? event.key
  return actionFor({ name, sequence: event.key.length === 1 ? event.key : "", ctrl: false, meta: false, shift: event.shiftKey })
}

/** What a key does in the reader, on top of the terminal key map. */
export type ReaderKey =
  /** The read key went down: read while held (or latch, by the setting). */
  | { type: "spaceDown" }
  | { type: "spaceUp" }
  /** A held key repeating: swallow it. */
  | { type: "repeat" }
  /** Faster or slower: change speed and show the speed tape. */
  | { type: "wpm"; delta: number }
  /** Previous or next sentence: show the sentence strip. */
  | { type: "sentence"; delta: 1 | -1 }
  /** Start or stop (Return by default). */
  | { type: "enter" }
  /** The close key: close an overlay, else leave the reader. */
  | { type: "escape" }
  | { type: "action"; action: Action }

/**
 * Classifies a key event for the reader under `keys`. The defaults follow the
 * Mac reader: hold Space to read, ↑ ↓ for speed, ← → by sentence, Esc to
 * leave. The digits still jump to a tenth. Presses with ctrl, meta or alt
 * are left to the browser unless bound.
 */
export function readerKey(event: BrowserKey, phase: "down" | "up", keys: Readonly<KeyBindings> = DEFAULT_KEYS): ReaderKey | undefined {
  if (phase === "up") return event.code === keys.read.code ? { type: "spaceUp" } : undefined
  const resolved = resolveKey(keys, event)
  if (resolved === undefined) return undefined
  if (event.repeat && (resolved === "read" || resolved === "toggle")) return { type: "repeat" }
  switch (resolved) {
    case "read":
      return { type: "spaceDown" }
    case "toggle":
      return { type: "enter" }
    case "faster":
      return { type: "wpm", delta: KEY_WPM_STEP }
    case "slower":
      return { type: "wpm", delta: -KEY_WPM_STEP }
    case "prevSentence":
      return { type: "sentence", delta: -1 }
    case "nextSentence":
      return { type: "sentence", delta: 1 }
    case "close":
      return { type: "escape" }
    case "prevParagraph":
    case "nextParagraph":
    case "stepBack":
    case "stepForward":
    case "restart":
    case "help":
      return { type: "action", action: { type: resolved } }
    case "jump": {
      const action = actionForKey(event)
      return action ? { type: "action", action } : undefined
    }
  }
}
