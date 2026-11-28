/** @jsxImportSource solid-js */
import { For, Show, type Accessor } from "solid-js"
import {
  APPEARANCE_OPTIONS,
  clampWpm,
  EDGE_OPTIONS,
  SPACE_BAR_OPTIONS,
  TOUCH_OPTIONS,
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

/**
 * The settings panel: appearance, theme, touch, word size, speed tape side,
 * space bar and starting speed. It only reports changes; the host stores
 * them.
 */
export function SettingsPanel(props: SettingsProps) {
  const set = (patch: Partial<Preferences>) => props.onChange({ ...props.prefs(), ...patch })
  const wpm = () => props.prefs().defaultWpm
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
      <Segmented label="Touch to read" options={TOUCH_OPTIONS} value={props.prefs().touch} onPick={(touch) => set({ touch })} />
      <Segmented label="Space bar" options={SPACE_BAR_OPTIONS} value={props.prefs().spaceBar} onPick={(spaceBar) => set({ spaceBar })} />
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
    </div>
  )
}
