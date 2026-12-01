// Renders the picture that link previews show for the site:
// apps/web/public/og.png, 1200 × 630. Needs Google Chrome.
import { join } from "node:path"
import { chromium } from "playwright-core"
import { HEADLINE, MASCOT, WORDMARK, poster, renderPoster } from "./poster.ts"

const OG = poster(
  `body { gap: 64px; }
  img { width: 470px; height: 470px; margin-top: -30px; }
  h1 { font-size: 124px; }
  .wordmark { position: absolute; left: 56px; bottom: 44px; font-size: 30px; }`,
  MASCOT + HEADLINE + WORDMARK,
)

const browser = await chromium.launch({ channel: "chrome", headless: true })
try {
  const context = await browser.newContext({ deviceScaleFactor: 1 })
  const path = join(import.meta.dirname, "../public/og.png")
  await renderPoster(context, path, 1200, 630, OG)
  console.log(`wrote ${path}`)
} finally {
  await browser.close()
}
