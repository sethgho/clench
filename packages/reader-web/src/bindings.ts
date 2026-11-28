/**
 * Keyboard bindings: each reader action is bound to one key, stored as a
 * `KeyboardEvent.code` plus modifiers so it survives layout and case changes.
 */

export type KeyAction =
  | "read"
  | "toggle"
  | "faster"
  | "slower"
  | "prevSentence"
  | "nextSentence"
  | "prevParagraph"
  | "nextParagraph"
  | "stepBack"
  | "stepForward"
  | "restart"
  | "help"
  | "close"

export interface KeyBinding {
  /** A `KeyboardEvent.code`, such as "Space" or "ArrowUp". */
  code: string
  shift: boolean
  ctrl: boolean
  alt: boolean
  meta: boolean
}

export type KeyBindings = Record<KeyAction, KeyBinding>

/** The fields of a browser `KeyboardEvent` the reader looks at. */
export interface BrowserKey {
  key: string
  code: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  shiftKey: boolean
  repeat?: boolean
}

const bind = (code: string, shift = false): KeyBinding => ({ code, shift, ctrl: false, alt: false, meta: false })

/** The actions in the order the settings panel lists them. */
export const KEY_ACTIONS: ReadonlyArray<readonly [KeyAction, string]> = [
  ["read", "Hold to read"],
  ["toggle", "Start or stop"],
  ["faster", "Faster"],
  ["slower", "Slower"],
  ["prevSentence", "Previous sentence"],
  ["nextSentence", "Next sentence"],
  ["prevParagraph", "Previous paragraph"],
  ["nextParagraph", "Next paragraph"],
  ["stepBack", "Back one word"],
  ["stepForward", "Forward one word"],
  ["restart", "Restart"],
  ["help", "Key help"],
  ["close", "Close the reader"],
]

export const DEFAULT_KEYS: Readonly<KeyBindings> = {
  read: bind("Space"),
  toggle: bind("Enter"),
  faster: bind("ArrowUp"),
  slower: bind("ArrowDown"),
  prevSentence: bind("ArrowLeft"),
  nextSentence: bind("ArrowRight"),
  prevParagraph: bind("BracketLeft"),
  nextParagraph: bind("BracketRight"),
  stepBack: bind("Comma"),
  stepForward: bind("Period"),
  restart: bind("KeyR"),
  help: bind("Slash", true),
  close: bind("Escape"),
}

export function actionLabel(action: KeyAction): string {
  return KEY_ACTIONS.find(([a]) => a === action)?.[1] ?? action
}

const sameBinding = (a: KeyBinding, b: KeyBinding) =>
  a.code === b.code && a.shift === b.shift && a.ctrl === b.ctrl && a.alt === b.alt && a.meta === b.meta

/**
 * Keys that stay with an action while it keeps its default binding: the
 * terminal reader's vim keys and `q`, shifted arrows for paragraphs, and `?`.
 */
function aliasMatches(action: KeyAction, e: BrowserKey): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  switch (action) {
    case "faster":
      return !e.shiftKey && e.key === "k"
    case "slower":
      return !e.shiftKey && e.key === "j"
    case "prevSentence":
      return !e.shiftKey && e.key === "h"
    case "nextSentence":
      return !e.shiftKey && e.key === "l"
    case "prevParagraph":
      return e.shiftKey && e.key === "ArrowLeft"
    case "nextParagraph":
      return e.shiftKey && e.key === "ArrowRight"
    case "help":
      return e.key === "?"
    case "close":
      return e.key === "q"
    case "read":
    case "toggle":
    case "stepBack":
    case "stepForward":
    case "restart":
      return false
  }
}

/** Whether `event` is exactly the key and modifiers of `binding`. */
export function matchesBinding(event: BrowserKey, binding: KeyBinding): boolean {
  return (
    event.code === binding.code &&
    event.shiftKey === binding.shift &&
    event.ctrlKey === binding.ctrl &&
    event.altKey === binding.alt &&
    event.metaKey === binding.meta
  )
}

/** The digit keys 0 to 9 jump to a tenth of the document and are not rebindable. */
export const JUMP_KEYS = "jump"

/** The action `event` triggers under `keys`, "jump" for the digits, or nothing. */
export function resolveKey(keys: Readonly<KeyBindings>, event: BrowserKey): KeyAction | typeof JUMP_KEYS | undefined {
  for (const [action] of KEY_ACTIONS) {
    if (matchesBinding(event, keys[action])) return action
  }
  for (const [action] of KEY_ACTIONS) {
    if (sameBinding(keys[action], DEFAULT_KEYS[action]) && aliasMatches(action, event)) return action
  }
  if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && /^[0-9]$/.test(event.key)) return JUMP_KEYS
  return undefined
}

const MODIFIER_CODES = /^(Shift|Control|Alt|Meta|OS)(Left|Right)$|^(CapsLock|NumLock|ScrollLock|Fn|ContextMenu)$/

/** Keys that cannot be bound: bare modifiers, Tab (focus order) and keys with no code. */
export function isBindable(event: Pick<BrowserKey, "code">): boolean {
  return event.code !== "" && event.code !== "Unidentified" && event.code !== "Tab" && !MODIFIER_CODES.test(event.code)
}

export function bindingFromEvent(event: BrowserKey): KeyBinding {
  return { code: event.code, shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey }
}

export type CaptureResult =
  | { ok: true; keys: KeyBindings }
  | { ok: false; reason: "unbindable" | "conflict"; with?: KeyAction | typeof JUMP_KEYS }

/**
 * Binds `event` to `action`, unless the key cannot be bound or another action
 * (or the digit keys) already answers to it.
 */
export function rebind(keys: Readonly<KeyBindings>, action: KeyAction, event: BrowserKey): CaptureResult {
  if (!isBindable(event)) return { ok: false, reason: "unbindable" }
  const taken = resolveKey(keys, event)
  if (taken !== undefined && taken !== action) return { ok: false, reason: "conflict", with: taken }
  return { ok: true, keys: { ...keys, [action]: bindingFromEvent(event) } }
}

export function resetKey(keys: Readonly<KeyBindings>, action: KeyAction): KeyBindings {
  return { ...keys, [action]: { ...DEFAULT_KEYS[action] } }
}

export function isDefaultKey(keys: Readonly<KeyBindings>, action: KeyAction): boolean {
  return sameBinding(keys[action], DEFAULT_KEYS[action])
}

const CODE_NAMES: Record<string, string> = {
  Space: "Space",
  Enter: "Return",
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  BracketLeft: "[",
  BracketRight: "]",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Minus: "-",
  Equal: "=",
  NumpadEnter: "Num Return",
}

/** The key's name on its own, for a keycap. */
export function codeName(code: string): string {
  const known = CODE_NAMES[code]
  if (known) return known
  const letter = /^Key([A-Z])$/.exec(code)
  if (letter) return letter[1] ?? code
  const digit = /^Digit([0-9])$/.exec(code)
  if (digit) return digit[1] ?? code
  const pad = /^Numpad(.+)$/.exec(code)
  if (pad) return `Num ${pad[1]}`
  return code
}

/** A binding's name with its modifiers, such as "Shift + /". */
export function bindingLabel(binding: KeyBinding): string {
  const parts: string[] = []
  if (binding.ctrl) parts.push("Ctrl")
  if (binding.alt) parts.push("Alt")
  if (binding.meta) parts.push("Cmd")
  if (binding.shift) parts.push("Shift")
  parts.push(codeName(binding.code))
  return parts.join(" + ")
}

function parseBinding(raw: unknown): KeyBinding | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.code !== "string" || !isBindable({ code: r.code })) return undefined
  return { code: r.code, shift: r.shift === true, ctrl: r.ctrl === true, alt: r.alt === true, meta: r.meta === true }
}

/**
 * Bindings from stored data of any shape: missing or invalid entries take
 * their defaults, and if two actions end up on one key the whole set is reset.
 */
export function parseKeys(raw: unknown): KeyBindings {
  const stored = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {}
  const keys = { ...DEFAULT_KEYS }
  for (const [action] of KEY_ACTIONS) keys[action] = parseBinding(stored[action]) ?? { ...DEFAULT_KEYS[action] }
  const seen: KeyBinding[] = []
  for (const [action] of KEY_ACTIONS) {
    if (seen.some((b) => sameBinding(b, keys[action]))) return { ...DEFAULT_KEYS }
    seen.push(keys[action])
  }
  return keys
}
