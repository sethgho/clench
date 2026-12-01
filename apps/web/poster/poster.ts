// The dark poster behind clench's promotional images: the mascot beside
// a few words, on ink. Pages are self-contained, so they render from
// `setContent` with no server.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { BrowserContext } from "playwright-core"

const root = join(import.meta.dirname, "../../..")

const dataUrl = (path: string, type: string) => `data:${type};base64,${readFileSync(join(root, path)).toString("base64")}`

const STYLE = `
  @font-face { font-family: "Anton"; src: url("${dataUrl("apps/web/landing/fonts/anton-latin-400-normal.woff2", "font/woff2")}") format("woff2"); }
  @font-face { font-family: "IBM Plex Mono"; font-weight: 500; src: url("${dataUrl("packages/reader-web/fonts/IBMPlexMono-Medium.woff2", "font/woff2")}") format("woff2"); }
  html, body { margin: 0; height: 100%; }
  body { display: flex; align-items: center; justify-content: center; background: #0B0B0C; color: #F8F0E0; overflow: hidden; }
  img { display: block; flex: none; }
  .hot { color: #FF5442; }
  .wordmark { font-family: "IBM Plex Mono", monospace; font-weight: 500; line-height: 1; letter-spacing: 0.02em; }
  h1 { margin: 0; font-family: "Anton", sans-serif; font-weight: 400; line-height: 0.96; text-transform: uppercase; }
  h1 span { display: block; }
`

export const MASCOT = `<img src="${dataUrl("assets/brand/mascot.svg", "image/svg+xml")}" alt="">`
export const WORDMARK = `<div class="wordmark">cl<span class="hot">e</span>nch</div>`
export const HEADLINE = `<h1><span>Read it</span><span class="hot">yourself,</span><span>meat bag.</span></h1>`

/** A poster page: the shared look, then `css` for this size's layout, then `body`. */
export const poster = (css: string, body: string) => `<!doctype html><meta charset="utf-8"><style>${STYLE}${css}</style>${body}`

/** Renders `html` at exactly `width` × `height` and writes it to `path` as a PNG without alpha. */
export async function renderPoster(context: BrowserContext, path: string, width: number, height: number, html: string): Promise<void> {
  const page = await context.newPage()
  await page.setViewportSize({ width, height })
  await page.setContent(html)
  await page.evaluate(() => document.fonts.ready)
  await page.locator("img").evaluate((img: HTMLImageElement) => img.decode())
  await page.screenshot({ path })
  await page.close()
}
