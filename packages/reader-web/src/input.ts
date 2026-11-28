import { actionFor, type Action } from "@clench/host"
import { KEY_WPM_STEP } from "./controller"

/** The fields of a browser `KeyboardEvent` the reader looks at. */
export interface BrowserKey {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat?: boolean
}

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
  /** Space went down: read while held (or toggle, by the setting). */
  | { type: "spaceDown" }
  | { type: "spaceUp" }
  /** A held key repeating: swallow it. */
  | { type: "repeat" }
  /** ↑ ↓ (k j): change speed and show the speed tape. */
  | { type: "wpm"; delta: number }
  /** ← → (h l): move by sentence and show the sentence strip. */
  | { type: "sentence"; delta: 1 | -1 }
  /** Return: Read now on the capture card, start or stop while reading. */
  | { type: "enter" }
  /** Esc: close an overlay, else leave the reader. */
  | { type: "escape" }
  | { type: "action"; action: Action }

/**
 * Classifies a key event for the reader, as on the Mac: hold Space to read,
 * ↑ ↓ for speed, ← → by sentence, Esc to leave. The terminal reader's other
 * keys (paragraphs, words, tenths, restart, help, q) keep working.
 */
export function readerKey(event: BrowserKey, phase: "down" | "up"): ReaderKey | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey) return undefined
  if (phase === "up") return event.key === " " ? { type: "spaceUp" } : undefined
  if (event.key === " ") return event.repeat ? { type: "repeat" } : { type: "spaceDown" }
  if (event.key === "Enter") return event.repeat ? { type: "repeat" } : { type: "enter" }
  if (event.key === "Escape") return { type: "escape" }
  if (!event.shiftKey) {
    switch (event.key) {
      case "ArrowUp":
      case "k":
        return { type: "wpm", delta: KEY_WPM_STEP }
      case "ArrowDown":
      case "j":
        return { type: "wpm", delta: -KEY_WPM_STEP }
      case "ArrowLeft":
      case "h":
        return { type: "sentence", delta: -1 }
      case "ArrowRight":
      case "l":
        return { type: "sentence", delta: 1 }
    }
  }
  const action = actionForKey(event)
  return action ? { type: "action", action } : undefined
}
