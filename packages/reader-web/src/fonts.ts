import monoMedium from "../fonts/IBMPlexMono-Medium.woff2?url"
import monoRegular from "../fonts/IBMPlexMono-Regular.woff2?url"
import monoSemiBold from "../fonts/IBMPlexMono-SemiBold.woff2?url"
import sansMedium from "../fonts/IBMPlexSans-Medium.woff2?url"
import sansRegular from "../fonts/IBMPlexSans-Regular.woff2?url"
import sansSemiBold from "../fonts/IBMPlexSans-SemiBold.woff2?url"

const FACES: ReadonlyArray<readonly [family: string, weight: number, url: string]> = [
  ["IBM Plex Sans", 400, sansRegular],
  ["IBM Plex Sans", 500, sansMedium],
  ["IBM Plex Sans", 600, sansSemiBold],
  ["IBM Plex Mono", 400, monoRegular],
  ["IBM Plex Mono", 500, monoMedium],
  ["IBM Plex Mono", 600, monoSemiBold],
]

/** `@font-face` rules for the bundled IBM Plex files (served with the app, never from a CDN). */
export const FONT_CSS = FACES.map(
  ([family, weight, url]) =>
    `@font-face { font-family: "${family}"; font-style: normal; font-weight: ${weight}; font-display: swap; src: url("${url}") format("woff2"); }`,
).join("\n")

const FONT_STYLE_ID = "clench-fonts"

/**
 * Adds the font faces to `doc` once. Font faces only apply from a
 * document's own stylesheets, never from inside a shadow root, so they
 * always go into the document head.
 */
export function installFonts(doc: Document): void {
  if (doc.getElementById(FONT_STYLE_ID)) return
  const style = doc.createElement("style")
  style.id = FONT_STYLE_ID
  style.textContent = FONT_CSS
  doc.head.appendChild(style)
}
