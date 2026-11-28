/** @jsxImportSource solid-js */
import { createSignal, For, onCleanup, Show, type Accessor } from "solid-js"
import {
  actionLabel,
  bindingLabel,
  DEFAULT_KEYS,
  isDefaultKey,
  KEY_ACTIONS,
  rebind,
  resetKey,
  type KeyAction,
} from "./bindings"
import {
  APPEARANCE_OPTIONS,
  clampWpm,
  EDGE_OPTIONS,
  READING_CONTROL_OPTIONS,
  WORD_SIZE_OPTIONS,
  type Preferences,
} from "./preferences"
import { PALETTES, THEME_FAMILIES, THEME_LABELS } from "./theme"

export interface SettingsProps {
  prefs: Accessor<Preferences>
  onChange: (next: Preferences) => void
  /** Shows a Done button that calls this. */
  onDone?: () => void
  /** The heading's id, for a dialog's `aria-labelledby`. */
  headingId?: string
  /** Element ids are prefixed with this, so two panels can share a page. */
  idPrefix?: string
  /** Show the key bindings; by default only where the pointer is fine and can hover. */
  showKeys?: boolean
}

/** A row of mutually exclusive buttons, as in the design's segmented controls. */
function Segmented<T extends string>(props: {
  label: string
  options: ReadonlyArray<readonly [T, string]>
  value: T
  onPick: (value: T) => void
  note?: string
}) {
  return (
    <div class="cr-group">
      <div class="cr-group-label">{props.label}</div>
      <div class="cr-seg" role="group" aria-label={props.label}>
        <For each={props.options}>
          {([value, label]) => (
            <button type="button" aria-pressed={props.value === value ? "true" : "false"} onClick={() => props.onPick(value)}>
              {label}
            </button>
          )}
        </For>
      </div>
      <Show when={props.note}>
        <p class="cr-group-note">{props.note}</p>
      </Show>
    </div>
  )
}

const FINE_POINTER = "(hover: hover) and (pointer: fine)"

/** Whether the device has a mouse-like pointer, and so a keyboard worth rebinding. */
function createFinePointer(): Accessor<boolean> {
  const query = typeof matchMedia === "function" ? matchMedia(FINE_POINTER) : undefined
  const [fine, setFine] = createSignal(query?.matches ?? true)
  if (query) {
    const onChange = () => setFine(query.matches)
    query.addEventListener("change", onChange)
    onCleanup(() => query.removeEventListener("change", onChange))
  }
  return fine
}

/** One action's binding: click it, press a key to capture, Esc to cancel. */
function KeyRow(props: { action: KeyAction; prefs: Accessor<Preferences>; onChange: (next: Preferences) => void }) {
  const [capturing, setCapturing] = createSignal(false)
  const [problem, setProblem] = createSignal("")
  const keys = () => props.prefs().keys
  const stop = () => {
    setCapturing(false)
    setProblem("")
  }
  const onKey = (event: KeyboardEvent) => {
    if (!capturing() || event.repeat) return
    if (event.code === "Tab") return
    event.preventDefault()
    event.stopPropagation()
    if (event.code === "Escape") return stop()
    const result = rebind(keys(), props.action, event)
    if (!result.ok) {
      if (result.reason === "conflict") {
        const owner = result.with === "jump" ? "jumping to a tenth" : actionLabel(result.with ?? props.action)
        const name = bindingLabel({ code: event.code, shift: event.shiftKey, ctrl: event.ctrlKey, alt: event.altKey, meta: event.metaKey })
        setProblem(`${name} is already used for ${owner}.`)
      }
      return
    }
    props.onChange({ ...props.prefs(), keys: result.keys })
    stop()
  }
  return (
    <div class="cr-key-row">
      <span class="cr-key-name">{actionLabel(props.action)}</span>
      <button
        type="button"
        class="cr-key-bind"
        data-capturing={capturing() ? "" : undefined}
        aria-label={`${actionLabel(props.action)}: ${bindingLabel(keys()[props.action])}. Press to change.`}
        on:keydown={onKey}
        onClick={() => {
          setProblem("")
          setCapturing(true)
        }}
        onBlur={stop}
      >
        <Show when={capturing()} fallback={<span class="cr-keycap">{bindingLabel(keys()[props.action])}</span>}>
          Press a key
        </Show>
      </button>
      <button
        type="button"
        class="cr-key-reset"
        disabled={isDefaultKey(keys(), props.action)}
        aria-label={`Reset ${actionLabel(props.action)}`}
        onClick={() => {
          props.onChange({ ...props.prefs(), keys: resetKey(keys(), props.action) })
          stop()
        }}
      >
        Reset
      </button>
      <Show when={problem()}>
        <p class="cr-key-problem" role="alert">
          {problem()}
        </p>
      </Show>
    </div>
  )
}

/**
 * The settings panel: appearance, theme, reading control, word size, speed
 * tape side, starting speed and, with a keyboard, key bindings. It only
 * reports changes; the host stores them.
 */
export function SettingsPanel(props: SettingsProps) {
  const set = (patch: Partial<Preferences>) => props.onChange({ ...props.prefs(), ...patch })
  const wpm = () => props.prefs().defaultWpm
  const fine = createFinePointer()
  const showKeys = () => props.showKeys ?? fine()
  const headingId = () => props.headingId ?? `${props.idPrefix ?? "cr"}-settings-h`
  return (
    <div class="cr-settings">
      <div class="cr-settings-head">
        <h2 id={headingId()} tabIndex={-1}>
          Settings
        </h2>
        <Show when={props.onDone}>
          <button type="button" class="cr-done" onClick={() => props.onDone?.()}>
            Done
          </button>
        </Show>
      </div>
      <Segmented label="Appearance" options={APPEARANCE_OPTIONS} value={props.prefs().appearance} onPick={(appearance) => set({ appearance })} />
      <div class="cr-group">
        <div class="cr-group-label">Theme</div>
        <div class="cr-themes" role="group" aria-label="Theme">
          <For each={THEME_FAMILIES}>
            {(family) => {
              const { light, dark } = PALETTES[family]
              return (
                <button
                  type="button"
                  class="cr-swatch"
                  aria-pressed={props.prefs().theme === family ? "true" : "false"}
                  style={{ background: light.bg }}
                  onClick={() => set({ theme: family })}
                >
                  <span class="cr-swatch-faces" aria-hidden="true">
                    <span style={{ background: light.bg, color: light.ink }}>
                      so<span style={{ color: light.accent, "font-weight": 500 }}>l</span>itude
                    </span>
                    <span style={{ background: dark.bg, color: dark.ink }}>
                      so<span style={{ color: dark.accent, "font-weight": 500 }}>l</span>itude
                    </span>
                  </span>
                  <span class="cr-swatch-name" style={{ background: light.bg, color: light.ink }}>
                    {THEME_LABELS[family]}
                  </span>
                </button>
              )
            }}
          </For>
        </div>
      </div>
      <Segmented
        label="Reading control"
        options={READING_CONTROL_OPTIONS}
        value={props.prefs().readingControl}
        onPick={(readingControl) => set({ readingControl })}
        note={
          props.prefs().readingControl === "hold"
            ? "Reads only while the read key or a touch is held."
            : "A quick tap keeps reading and the next tap stops; a longer hold reads only while held."
        }
      />
      <Segmented label="Word size" options={WORD_SIZE_OPTIONS} value={props.prefs().wordSize} onPick={(wordSize) => set({ wordSize })} />
      <Segmented label="Speed tape slides in from" options={EDGE_OPTIONS} value={props.prefs().tapeSide} onPick={(tapeSide) => set({ tapeSide })} />
      <div class="cr-group">
        <div class="cr-group-label" id={`${props.idPrefix ?? "cr"}-wpm-label`}>
          Starting speed
        </div>
        <div class="cr-stepper" role="group" aria-labelledby={`${props.idPrefix ?? "cr"}-wpm-label`}>
          <button type="button" aria-label="Slower" onClick={() => set({ defaultWpm: clampWpm(wpm() - 10) })}>
            −
          </button>
          <output aria-live="polite">{wpm()} wpm</output>
          <button type="button" aria-label="Faster" onClick={() => set({ defaultWpm: clampWpm(wpm() + 10) })}>
            +
          </button>
        </div>
        <p class="cr-group-note">Where reading starts. Changing the speed while reading also changes it.</p>
      </div>
      <Show when={showKeys()}>
        <div class="cr-group" role="group" aria-label="Keys">
          <div class="cr-keys-head">
            <div class="cr-group-label">Keys</div>
            <button
              type="button"
              class="cr-key-reset"
              disabled={KEY_ACTIONS.every(([action]) => isDefaultKey(props.prefs().keys, action))}
              onClick={() => set({ keys: { ...DEFAULT_KEYS } })}
            >
              Reset all
            </button>
          </div>
          <For each={KEY_ACTIONS}>{([action]) => <KeyRow action={action} prefs={props.prefs} onChange={props.onChange} />}</For>
          <p class="cr-group-note">Click a key, then press the new one. Esc cancels.</p>
        </div>
      </Show>
    </div>
  )
}
