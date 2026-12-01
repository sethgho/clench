// Makes the Chrome Web Store images: five 1280 × 800 screenshots of the
// extension reading demo-article.html, and the two promotional tiles.
// Needs `bun run ext:build:e2e` first (`bun run ext:shots` does both) and
// Playwright's Chromium (`node_modules/.bin/playwright-core install chromium`).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, type BrowserContext, type Frame, type Page, type Worker } from "playwright-core"
import { HEADLINE, MASCOT, WORDMARK, poster, renderPoster } from "../../web/poster/poster.ts"

const here = import.meta.dirname
const shots = join(here, "screenshots")

/** Where the demo article appears to live. Nothing is fetched: the test build is allowed this address and the article is served from this folder. */
const ARTICLE_URL = "https://clench.sethgholson.com/field-notes/read-it-yourself"
const SCREEN = { width: 1280, height: 800 }
/** The word on screen in the reading screenshot. */
const READING_WORD = "everything."

/** A copy of the test build whose one host permission is the demo article's site. */
function extensionFor(site: string, dir: string): string {
  const copy = join(dir, "extension")
  cpSync(join(here, "../dist-e2e"), copy, { recursive: true })
  const path = join(copy, "manifest.json")
  const manifest = JSON.parse(readFileSync(path, "utf8")) as { host_permissions?: string[] }
  manifest.host_permissions = [`${new URL(site).origin}/*`]
  writeFileSync(path, JSON.stringify(manifest, null, 2))
  return copy
}

async function readerFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const frame = page.frames().find((f) => f.url().startsWith("chrome-extension://") && f.url().endsWith("/reader.html"))
    if (frame) return frame
    await page.waitForTimeout(50)
  }
  throw new Error("the reader frame never appeared")
}

async function screenshots(context: BrowserContext, worker: Worker): Promise<void> {
  const page = await context.newPage()
  await page.setViewportSize(SCREEN)
  await page.goto(ARTICLE_URL)
  await page.bringToFront()
  const save = (name: string) => page.screenshot({ path: join(shots, `${name}.png`) })

  await worker.evaluate(() => (globalThis as unknown as { clenchOpenActiveTab(): Promise<void> }).clenchOpenActiveTab())
  const frame = await readerFrame(page)
  await frame.waitForSelector(".cr-card")
  await page.waitForTimeout(500)
  await save("01-card")

  await page.keyboard.press("Enter")
  await frame.waitForSelector(".cr-sentence")

  // Holding the mouse button reads; dragging up while it is held brings in the speed tape.
  const x = SCREEN.width / 2
  const y = SCREEN.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.waitForTimeout(150)
  await page.mouse.move(x, y - 70, { steps: 8 })
  await frame.waitForSelector(".cr-dial[data-shown]")
  // The last word of the first sentence stays up longest, so it is the one to catch.
  // The tape leaves when the speed stops changing, so the pointer keeps moving a little until then.
  let caught = false
  const word = frame
    .waitForFunction((wanted) => document.querySelector(".cr-word")?.textContent?.trim() === wanted, READING_WORD, { polling: "raf" })
    .then(() => (caught = true))
  for (let i = 0; !caught; i++) {
    await page.mouse.move(x, y - 70 - (i % 2))
    await page.waitForTimeout(60)
  }
  await word
  await save("02-reading")
  await page.mouse.up()

  // The sentence and the hints come back shortly after a pause.
  await page.mouse.move(x, y + 250)
  await frame.waitForSelector(".cr-sentence")
  await page.waitForTimeout(1600)
  await save("03-paused")

  const map = await frame.getByRole("slider", { name: /Document map/ }).boundingBox()
  if (!map) throw new Error("no document map")
  await page.mouse.move(map.x + map.width / 2, map.y + map.height * 0.58)
  await frame.waitForSelector(".cr-bubble")
  await page.waitForTimeout(400)
  await save("04-map")

  await page.mouse.move(x, y)
  await frame.getByRole("button", { name: "Settings" }).click()
  const dialog = frame.getByRole("dialog", { name: "Settings" })
  await dialog.getByRole("group", { name: "Appearance" }).getByRole("button", { name: "Dark" }).click()
  await page.waitForTimeout(500)
  await save("05-settings")
  await page.close()
}

const SMALL_TILE = poster(
  `body { gap: 22px; }
  img { width: 196px; height: 196px; margin-top: -14px; }
  .wordmark { font-size: 46px; }`,
  MASCOT + WORDMARK,
)

const MARQUEE_TILE = poster(
  `body { gap: 72px; }
  img { width: 452px; height: 452px; margin-top: -30px; }
  h1 { font-size: 118px; }`,
  MASCOT + HEADLINE,
)

const work = mkdtempSync(join(tmpdir(), "clench-store-"))
let context: BrowserContext | undefined
try {
  mkdirSync(shots, { recursive: true })
  const extension = extensionFor(ARTICLE_URL, work)
  context = await chromium.launchPersistentContext(join(work, "profile"), {
    channel: "chromium",
    headless: true,
    viewport: SCREEN,
    deviceScaleFactor: 1,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  })
  const article = readFileSync(join(here, "demo-article.html"))
  await context.route(/^https?:\/\//, (route) =>
    route.request().url() === ARTICLE_URL ? route.fulfill({ contentType: "text/html; charset=utf-8", body: article }) : route.abort(),
  )
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))
  await screenshots(context, worker)
  await renderPoster(context, join(here, "promo-small.png"), 440, 280, SMALL_TILE)
  await renderPoster(context, join(here, "promo-marquee.png"), 1400, 560, MARQUEE_TILE)
  console.log(`wrote ${shots} and the promo tiles`)
} finally {
  await context?.close()
  rmSync(work, { recursive: true, force: true })
}
