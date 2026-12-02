// Renders the mascot's face as the site's tab icon and the extension's
// icons, from the masters in assets/brand. Needs Google Chrome.
//
//     python3 scripts/mascot.py && node scripts/icons.mts
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { chromium, type Page } from "playwright-core"

const root = join(import.meta.dirname, "..")
const TINY = "assets/brand/mascot-tiny.svg"
const SMALL = "assets/brand/mascot-small.svg"
const FULL = "assets/brand/mascot.svg"

/** The square view box that just holds everything the drawing paints. */
async function inked(page: Page, svg: string): Promise<string> {
  await page.setContent(`<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`)
  return page.locator("img").evaluate(async (img: HTMLImageElement) => {
    await img.decode()
    const [x0, y0, w, h] = (/viewBox="([^"]+)"/.exec(atob(img.src.split(",")[1]!))![1]!).split(" ").map(Number) as [number, number, number, number]
    const n = 1024
    const canvas = Object.assign(document.createElement("canvas"), { width: n, height: n })
    const ctx = canvas.getContext("2d")!
    ctx.drawImage(img, 0, 0, n, n)
    const alpha = ctx.getImageData(0, 0, n, n).data
    let left = n, top = n, right = -1, bottom = -1
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (alpha[(y * n + x) * 4 + 3] === 0) continue
      left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1)
    }
    const side = Math.max(right - left, bottom - top)
    const unit = w / n
    return [x0 + ((left + right - side) / 2) * unit, y0 + ((top + bottom - side) / 2) * (h / n), side * unit, side * unit].map((v) => v.toFixed(1)).join(" ")
  })
}

/**
 * Writes `source` as a `size` px PNG on a clear ground. With `clear`, the
 * drawing is cropped to what it paints and that many px are left empty on
 * every side.
 */
async function render(page: Page, source: string, path: string, size: number, clear?: number): Promise<void> {
  let svg = readFileSync(join(root, source), "utf8")
  if (clear !== undefined) svg = svg.replace(/viewBox="[^"]+"/, `viewBox="${await inked(page, svg)}"`)
  const inner = size - 2 * (clear ?? 0)
  svg = svg.replace(/ width="[^"]+" height="[^"]+"/, ` width="${inner}" height="${inner}" style="display:block;margin:${clear ?? 0}px"`)
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<body style="margin:0">${svg}`)
  await page.screenshot({ path: join(root, path), omitBackground: true })
  console.log(`wrote ${path}`)
}

const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const page = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage()
  for (const size of [16, 32, 48]) {
    const source = size === 16 ? TINY : SMALL
    await render(page, source, `apps/web/public/icons/face-${size}.png`, size)
    await render(page, source, `apps/extension/public/icons/icon-${size}.png`, size)
  }
  // The Chrome Web Store asks for a 96 px drawing with 16 px of clear space around it.
  await render(page, FULL, "apps/extension/public/icons/icon-128.png", 128, 16)
} finally {
  await browser.close()
}
