// Loads the e2e build of the extension into Chromium and drives it against
// local pages. Needs `bun run ext:build:e2e` first (`bun run ext:e2e` does both)
// and Playwright's Chromium (`node_modules/.bin/playwright-core install chromium`).
import { createServer, type Server } from "node:http"
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { chromium, type BrowserContext, type Frame, type Page, type Worker } from "playwright-core"

const root = join(import.meta.dirname, "../../..")
const extensionDir = join(import.meta.dirname, "../dist-e2e")
const shotsDir = (() => {
  const i = process.argv.indexOf("--shots")
  return i >= 0 ? process.argv[i + 1] : undefined
})()

async function shot(page: Page, name: string): Promise<void> {
  if (!shotsDir) return
  mkdirSync(shotsDir, { recursive: true })
  // Let fades settle (chrome comes back 450 ms after a pause).
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(shotsDir, `${name}.png`) })
}

const truth: Record<string, { start: string }> = JSON.parse(readFileSync(join(root, "fixtures/truth.json"), "utf8"))

const ARTICLE = [
  "Quartz clocks keep surprisingly good time because a crystal vibrates at a steady rate.",
  "Engineers count those vibrations and turn them into seconds, minutes and hours without any fuss.",
  "The same trick, repeated a billion times a second, drives the processors inside our phones.",
]
const SPA = `<!doctype html><html><head><meta charset="utf-8"><title>Rendered later</title></head>
<body><div id="app"></div><input id="note" aria-label="note"><div style="height:4000px"></div>
<script>
  setTimeout(() => {
    const main = document.createElement("article")
    const h = document.createElement("h1"); h.textContent = "Clocks and crystals"; main.append(h)
    for (const text of ${JSON.stringify(ARTICLE)}) { const p = document.createElement("p"); p.textContent = text; main.append(p) }
    document.getElementById("app").append(main)
  }, 50)
</script></body></html>`

/** A page whose scrollbars take room in the window, as they do wherever scrollbars are always shown. */
const SCROLLBARS = `<!doctype html><html><head><meta charset="utf-8"><title>Scrollbars</title>
<style>html::-webkit-scrollbar { width: 16px; height: 16px; }</style></head>
<body><article><h1>Clocks and crystals</h1>${ARTICLE.map((text) => `<p>${text}</p>`).join("")}</article>
<div style="width:3000px;height:4000px"></div></body></html>`

function serve(): Promise<{ server: Server; origin: string }> {
  let goneAsked = 0
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname
    // A PDF the site serves once and refuses afterwards, as an expired download link does.
    if (path === "/gone.pdf") {
      if (goneAsked++ === 0) res.writeHead(200, { "content-type": "application/pdf", "cache-control": "no-store" }).end(readFileSync(join(root, "fixtures/attention.pdf")))
      else res.writeHead(404).end()
      return
    }
    if (path === "/spa.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(SPA)
      return
    }
    if (path === "/scrollbars.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(SCROLLBARS)
      return
    }
    const match = /^\/fixture\/([\w.-]+\.(html|pdf))$/.exec(path)
    if (!match?.[1]) {
      res.writeHead(404).end()
      return
    }
    try {
      res.writeHead(200, { "content-type": match[2] === "pdf" ? "application/pdf" : "text/html; charset=utf-8" }).end(readFileSync(join(root, "fixtures", match[1])))
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      resolve({ server, origin: `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}` })
    }),
  )
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

const squash = (text: string) => text.replace(/\s+/g, " ").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase()

const results: Array<{ name: string; ok: boolean }> = []
async function check(name: string, fn: () => Promise<string | void>): Promise<void> {
  try {
    const detail = await fn()
    results.push({ name, ok: true })
    console.log(`ok   ${name}${detail ? ` (${detail})` : ""}`)
  } catch (error) {
    results.push({ name, ok: false })
    console.log(`FAIL ${name}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`)
  }
}

// Chrome's PDF viewer is an extension page too, so the scheme alone does not pick out the reader.
const isReader = (frame: Frame): boolean => frame.url().startsWith("chrome-extension://") && frame.url().endsWith("/reader.html")

async function readerFrame(page: Page): Promise<Frame> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const frame = page.frames().find(isReader)
    if (frame) return frame
    await page.waitForTimeout(50)
  }
  throw new Error("the reader frame never appeared")
}

// Playwright learns about a detached frame through a separate protocol event, so the
// frame list can trail the DOM removal of the iframe's host.
async function readerFrameGone(page: Page): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (!page.frames().some(isReader)) return
    await page.waitForTimeout(25)
  }
  throw new Error("reader frame still present")
}

async function overlayCount(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.children.length)
}

async function firstWord(frame: Frame): Promise<string> {
  const handle = await frame.waitForFunction(() => document.querySelector(".cr-word")?.textContent?.trim() || false, null, { polling: "raf" })
  return String(await handle.jsonValue())
}

async function main(): Promise<void> {
  const { server, origin } = await serve()
  const profile = mkdtempSync(join(tmpdir(), "clench-ext-"))
  let context: BrowserContext | undefined
  try {
    context = await chromium.launchPersistentContext(profile, {
      channel: "chromium",
      headless: true,
      // Playwright hides scrollbars in headless Chromium; the pages people read have them.
      ignoreDefaultArgs: ["--hide-scrollbars"],
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    })
    const worker: Worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))
    const extensionOrigin = new URL(worker.url()).origin

    const foreign: string[] = []
    context.on("request", (request) => {
      const frameUrl = (() => {
        try {
          return request.frame().url()
        } catch {
          return ""
        }
      })()
      const fromExtension = request.serviceWorker() !== null || frameUrl.startsWith(extensionOrigin)
      if (fromExtension && !request.url().startsWith(extensionOrigin) && !request.url().startsWith("data:") && !request.url().startsWith("blob:")) foreign.push(request.url())
    })
    // Pages in the fixtures reference third-party hosts; nothing leaves the machine.
    await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort())

    const open = async (path: string): Promise<Page> => {
      const page = await context!.newPage()
      await page.goto(`${origin}${path}`)
      await page.bringToFront()
      return page
    }
    // Opens a PDF and waits, as a person does, until Chrome's viewer has drawn it: the viewer takes the keyboard when it starts.
    const openPdf = async (path: string): Promise<Page> => {
      const page = await open(path)
      const deadline = Date.now() + 10_000
      while (Date.now() < deadline) {
        const viewer = page.frames().find((f) => f.url().startsWith("chrome-extension://") && !isReader(f))
        const drawn = page.frames().some((f) => f !== page.mainFrame() && f.url() === page.url())
        if (viewer && drawn && (await viewer.evaluate(() => document.readyState === "complete").catch(() => false))) break
        await page.waitForTimeout(50)
      }
      await page.waitForTimeout(500)
      return page
    }
    const trigger = (): Promise<void> => worker.evaluate(() => (globalThis as unknown as { clenchOpenActiveTab(): Promise<void> }).clenchOpenActiveTab())

    await check("reads a page whose text is rendered by JavaScript", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      const before = await overlayCount(page)
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      const title = await frame.textContent(".cr-title"); assert(title === "Rendered later", `title was ${JSON.stringify(title)}`)
      await page.keyboard.press("Space")
      const word = await firstWord(frame)
      assert(word === "Clocks", `first word was ${JSON.stringify(word)}`)
      assert((await overlayCount(page)) === before + 1, "exactly one overlay element expected")
      await page.close()
      return `first word ${word}`
    })

    await check("Esc removes the overlay and restores focus and scroll", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      await page.focus("#note")
      await page.evaluate(() => window.scrollTo(0, 700))
      const before = await overlayCount(page)
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.keyboard.press("Escape")
      await page.waitForFunction((n) => document.documentElement.children.length === n, before)
      await readerFrameGone(page)
      const state = await page.evaluate(() => ({ focus: document.activeElement?.id, y: Math.round(window.scrollY) }))
      assert(state.focus === "note", `focus was ${state.focus}`)
      assert(state.y === 700, `scrollY was ${state.y}`)
      await page.close()
    })

    await check("Esc closes the keys help first, then the reader", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      const before = await overlayCount(page)
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      await page.keyboard.press("?")
      await frame.waitForSelector("[role=dialog]")
      await page.keyboard.press("Escape")
      await frame.waitForSelector("[role=dialog]", { state: "detached" })
      assert((await overlayCount(page)) === before + 1, "reader closed with the help")
      await page.keyboard.press("Escape")
      await page.waitForFunction((n) => document.documentElement.children.length === n, before)
      await page.close()
    })

    await check("the toolbar action toggles: a second press closes the reader", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      const before = await overlayCount(page)
      await trigger()
      await readerFrame(page)
      await trigger()
      await page.waitForFunction((n) => document.documentElement.children.length === n, before)
      await page.close()
    })

    await check("the reader fits inside the page's scrollbars", async () => {
      const page = await open("/scrollbars.html")
      const room = await page.evaluate(() => ({
        width: document.documentElement.clientWidth,
        height: document.documentElement.clientHeight,
        window: [window.innerWidth, window.innerHeight],
      }))
      assert(room.width < room.window[0]! && room.height < room.window[1]!, `the page's scrollbars take no room: ${JSON.stringify(room)}`)
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      const size = await frame.evaluate(() => [window.innerWidth, window.innerHeight])
      assert(size[0] === room.width && size[1] === room.height, `reader is ${size.join(" × ")} in a page with ${room.width} × ${room.height} clear of its scrollbars`)
      await page.close()
      return `${size.join(" × ")} in a ${room.window.join(" × ")} window`
    })

    await check("a saved article page reads from its first sentence", async () => {
      const page = await open("/fixture/05-static-matklad.html")
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      await page.keyboard.press("Enter")
      await firstWord(frame)
      const start = squash(truth["05-static-matklad"]?.start ?? "")
      // The first sentence of the article, after at most a heading or two.
      const seen: string[] = []
      for (let i = 0; i < 4; i++) {
        await frame.waitForSelector(".cr-sentence")
        seen.push(squash((await frame.textContent(".cr-sentence")) ?? ""))
        if (start && seen.at(-1)!.includes(start)) break
        await page.keyboard.press("ArrowRight")
      }
      assert(start && seen.at(-1)!.includes(start), `no sentence held the article's first sentence: ${seen.join(" | ").slice(0, 200)}`)
      await page.keyboard.press("Escape")
      await page.close()
    })

    await check("the capture card shows the engine's map, sections and minutes over the dimmed page", async () => {
      const page = await open("/fixture/05-static-matklad.html")
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-card")
      const card = await frame.evaluate(() => ({
        ticks: document.querySelectorAll(".cr-barcode > span").length,
        facts: document.querySelector(".cr-facts")?.textContent ?? "",
        backdrop: document.querySelector<HTMLElement>(".clench-reader")?.dataset.backdrop,
        bg: getComputedStyle(document.querySelector(".clench-reader")!).backgroundColor,
        focused: document.activeElement?.textContent ?? "",
      }))
      assert(card.ticks > 3, `${card.ticks} map ticks`)
      assert(/\d[\d,]* words/.test(card.facts) && /\d+ min at \d+ wpm/.test(card.facts), card.facts)
      assert(card.backdrop === "page" && /rgba\(.*0\.55\)/.test(card.bg), `backdrop ${card.backdrop} ${card.bg}`)
      assert(card.focused.startsWith("Read now"), `focus on ${card.focused}`)
      await shot(page, "ext-01-capture")
      await page.keyboard.press("Enter")
      await frame.waitForSelector(".cr-surface")
      await frame.waitForSelector(".cr-sentence")
      await shot(page, "ext-02-paused")
      await page.keyboard.down(" ")
      await page.waitForTimeout(700)
      const playing = await frame.evaluate(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
      await shot(page, "ext-03-reading")
      await page.keyboard.up(" ")
      await page.waitForTimeout(50)
      const after = await frame.evaluate(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
      assert(playing && !after, `held Space: playing ${playing}, after release ${after}`)
      await page.keyboard.press("ArrowUp")
      await page.keyboard.press("ArrowRight")
      await frame.waitForSelector(".cr-strip[data-shown]")
      await shot(page, "ext-04-speed-and-strip")
      await page.keyboard.press("Escape")
      await page.close()
      return card.facts.trim()
    })

    await check("settings changed in the reader are kept in chrome.storage.local", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-card")
      await page.keyboard.press("Enter")
      await frame.getByRole("button", { name: "Settings" }).click()
      const dialog = frame.getByRole("dialog", { name: "Settings" })
      await dialog.getByRole("group", { name: "Appearance" }).getByRole("button", { name: "Dark" }).click()
      await dialog.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Sage" }).click()
      await shot(page, "ext-05-settings")
      await page.keyboard.press("Escape")
      await frame.waitForSelector("[role=dialog]", { state: "detached" })
      const stored = await worker.evaluate(() => chrome.storage.local.get("preferences"))
      const prefs = stored.preferences as { appearance?: string; theme?: string } | undefined
      assert(prefs?.appearance === "dark" && prefs.theme === "sage", JSON.stringify(stored))
      await shot(page, "ext-06-dark-paused")
      await page.keyboard.press("Escape")
      await readerFrameGone(page)
      const again = await open("/spa.html")
      await again.waitForFunction(() => document.querySelector("article"))
      await trigger()
      const next = await readerFrame(again)
      await next.waitForSelector(".cr-card")
      const appearance = await next.evaluate(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.appearance)
      assert(appearance === "dark", `a new reader opened ${appearance}`)
      await worker.evaluate(() => chrome.storage.local.clear())
      await again.keyboard.press("Escape")
      await again.close()
      await page.close()
    })

    await check("by default a tap of Space does not keep reading; a key rebound in settings reads and is stored", async () => {
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-card")
      const playing = () => frame.evaluate(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
      await page.keyboard.press("Enter")
      await frame.waitForSelector(".cr-surface")
      await page.keyboard.press("Space")
      await page.waitForTimeout(400)
      assert(!(await playing()), "a tap of Space latched reading in the default hold mode")
      await frame.getByRole("button", { name: "Settings" }).click()
      const dialog = frame.getByRole("dialog", { name: "Settings" })
      const keys = dialog.getByRole("group", { name: "Keys" })
      await keys.getByRole("button", { name: /^Hold to read: Space/ }).click()
      await page.keyboard.press("ArrowUp")
      const problem = ((await keys.getByRole("alert").textContent()) ?? "").trim()
      assert(/already used for Faster/.test(problem), `conflict message was "${problem}"`)
      await page.keyboard.press("f")
      await keys.getByRole("button", { name: /^Hold to read: F/ }).waitFor()
      await page.keyboard.press("Escape")
      await frame.waitForSelector("[role=dialog]", { state: "detached" })
      const stored = await worker.evaluate(() => chrome.storage.local.get("preferences"))
      const code = (stored.preferences as { keys?: { read?: { code?: string } } } | undefined)?.keys?.read?.code
      assert(code === "KeyF", `stored read key ${code}`)
      await frame.locator(".cr-surface").focus()
      await page.keyboard.down("f")
      await page.waitForTimeout(600)
      const held = await playing()
      await page.keyboard.up("f")
      await page.waitForTimeout(50)
      assert(held && !(await playing()), `rebound key: playing ${held}, after release ${await playing()}`)
      await page.keyboard.press("Escape")
      await readerFrameGone(page)
      await page.close()
    })

    await check("a stored close key closes the reader and Esc no longer does", async () => {
      await worker.evaluate(() =>
        chrome.storage.local.set({ preferences: { keys: { close: { code: "KeyX", shift: false, ctrl: false, alt: false, meta: false } } } }),
      )
      const page = await open("/spa.html")
      await page.waitForFunction(() => document.querySelector("article"))
      const before = await overlayCount(page)
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-card")
      await page.keyboard.press("Escape")
      await page.waitForTimeout(300)
      assert((await overlayCount(page)) === before + 1, "Esc still closed the reader")
      await page.keyboard.press("x")
      await page.waitForFunction((n) => document.documentElement.children.length === n, before)
      await worker.evaluate(() => chrome.storage.local.clear())
      await page.close()
    })

    await check("a page with no article text shows the partial warning", async () => {
      const page = await open("/fixture/15-spa-bsky.html")
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-warn")
      const warning = squash((await frame.textContent(".cr-warn")) ?? "")
      assert(warning.includes("only part of this page could be extracted"), `warning was: ${warning}`)
      await page.keyboard.press("Escape")
      await page.close()
    })

    await check("a PDF tab is read from the file's bytes, since the tab's markup holds none of its text", async () => {
      const page = await openPdf("/fixture/attention.pdf")
      const shell = await page.evaluate(() => ({ type: document.contentType, text: document.body.innerText.trim() }))
      assert(shell.type === "application/pdf" && shell.text === "", JSON.stringify(shell))
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".cr-title")
      const title = await frame.textContent(".cr-title")
      assert(title === "Attention Is All You Need", `title was ${JSON.stringify(title)}`)
      await shot(page, "pdf-capture")
      await page.keyboard.press("Enter")
      const word = await firstWord(frame)
      await page.keyboard.press("Escape")
      await readerFrameGone(page)
      await page.close()
      return `first word ${word}`
    })

    await check("a PDF the site will not serve a second time says so", async () => {
      const page = await openPdf("/gone.pdf")
      await trigger()
      const frame = await readerFrame(page)
      await frame.waitForSelector(".notice")
      await frame.waitForFunction(() => /Could not read/.test(document.querySelector(".notice")?.textContent ?? ""))
      const text = squash((await frame.textContent(".notice p")) ?? "")
      assert(text === "could not read this pdf: the site answered 404 when asked for the file again.", text)
      await page.keyboard.press("Escape")
      await readerFrameGone(page)
      await page.close()
    })

    await check("the extension's worker and reader page make no network requests", async () => {
      assert(foreign.length === 0, `requests outside the extension: ${foreign.join(", ")}`)
    })

    await check("a page that cannot be injected marks the toolbar button", async () => {
      const page = await context!.newPage()
      await page.goto("chrome://version")
      await page.bringToFront()
      await trigger()
      const badge = await worker.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
        return tab?.id === undefined ? "" : chrome.action.getBadgeText({ tabId: tab.id })
      })
      assert(badge === "!", `badge was ${JSON.stringify(badge)}`)
      await page.close()
    })
  } finally {
    await context?.close()
    server.close()
    rmSync(profile, { recursive: true, force: true })
  }
  const failed = results.filter((r) => !r.ok).length
  console.log(`\n${results.length - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
}

await main()
