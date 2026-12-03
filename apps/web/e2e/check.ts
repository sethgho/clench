// Drives the built site (the landing page at the root, the reader under
// read/) in the locally installed Google Chrome.
//
//   node apps/web/e2e/check.ts                 serves apps/web/dist at / and checks it
//   node apps/web/e2e/check.ts --url <site>    checks a deployed copy instead
//   --dir <path>                               serves another build (e.g. a downloaded Pages artifact)
//   --shots <dir>                              also saves screenshots there
//   --headed                                   shows the browser
//
// It needs network access for the URL checks and is not part of CI.
import { createServer, type Server } from "node:http"
import { mkdirSync, readFileSync, statSync } from "node:fs"
import { extname, join, normalize } from "node:path"
import { chromium, type Browser, type Page } from "playwright-core"

const root = join(import.meta.dirname, "../../..")
const args = process.argv.slice(2)
const option = (name: string) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}
const shots = option("--shots")
const headed = args.includes("--headed")
const fixture = readFileSync(join(root, "fixtures/01-iankduncan.html"), "utf8")
const RAW_MD = "https://raw.githubusercontent.com/sethgho/clench/main/README.md"
const CORS_BLOCKED = "https://example.com/"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
}

/** A static server for the build, mounted at the site root. */
function serve(dir: string): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname
    let file = normalize(join(dir, decodeURIComponent(path.slice(1))))
    if (!file.startsWith(dir)) {
      res.writeHead(403).end()
      return
    }
    try {
      if (statSync(file).isDirectory()) file = join(file, "index.html")
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" })
      res.end(readFileSync(file))
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => {
    const address = server.address()
    const port = typeof address === "object" && address ? address.port : 0
    resolve({ server, url: `http://127.0.0.1:${port}/` })
  }))
}

const results: Array<{ name: string; ok: boolean; detail?: string }> = []
async function check(name: string, fn: () => Promise<string | void>): Promise<void> {
  try {
    const detail = await fn()
    results.push({ name, ok: true, detail: detail || undefined })
    console.log(`ok   ${name}${detail ? ` (${detail})` : ""}`)
  } catch (error) {
    const detail = error instanceof Error ? error.message.split("\n")[0] : String(error)
    results.push({ name, ok: false, detail })
    console.log(`FAIL ${name}: ${detail}`)
  }
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function shot(page: Page, name: string): Promise<void> {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  // Let fades settle (chrome comes back 450 ms after a pause).
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(shots, `${name}.png`) })
}

async function engineReady(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Read", exact: true }).and(page.locator(":enabled")).waitFor({ timeout: 20_000 })
}

async function pasteAndRead(page: Page, text: string): Promise<void> {
  await page.locator("#paste").fill(text)
  await page.getByRole("button", { name: "Read", exact: true }).click()
  await page.locator(".clench-reader .cr-title").waitFor()
}

async function readyText(page: Page): Promise<string> {
  return (await page.locator(".clench-reader .cr-card").innerText()).replace(/\s+/g, " ")
}

async function noHorizontalScroll(page: Page): Promise<string> {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  assert(scroll <= client, `page is ${scroll}px wide in a ${client}px viewport`)
  return `${scroll}px in ${client}px`
}

/** The sentence under the word must end above the hints, show whole lines, and keep the current word in view. */
async function sentenceClearOfHints(page: Page): Promise<string> {
  const m = await page.locator(".clench-reader").evaluate((reader) => {
    const box = (sel: string) => reader.querySelector(sel)?.getBoundingClientRect()
    const sentence = reader.querySelector<HTMLElement>(".cr-sentence")
    return {
      sentence: box(".cr-sentence"), hints: box(".cr-hints"), current: box(".cr-sentence .cr-current"),
      lineHeight: sentence ? parseFloat(getComputedStyle(sentence).lineHeight) : 0,
      full: sentence?.scrollHeight ?? 0,
    }
  })
  assert(m.sentence && m.hints && m.current, "no sentence, hints or current word on screen")
  assert(m.sentence.bottom <= m.hints.top, `the sentence ends at ${Math.round(m.sentence.bottom)} but the hints start at ${Math.round(m.hints.top)}`)
  const lines = m.sentence.height / m.lineHeight
  assert(Math.abs(lines - Math.round(lines)) < 0.02 && lines >= 1, `the sentence shows ${lines.toFixed(2)} lines`)
  assert(m.current.top >= m.sentence.top - 1 && m.current.bottom <= m.sentence.bottom + 1, "the current word is scrolled out of the sentence")
  return `${Math.round(lines)} of ${Math.round(m.full / m.lineHeight)} lines, ${Math.round(m.hints.top - m.sentence.bottom)}px clear`
}

/** Steps to the demo's longest sentence, which wraps to several lines. */
async function toLongSentence(page: Page): Promise<void> {
  await page.locator("#demo").scrollIntoViewIfNeeded()
  const surface = page.locator("#demo .cr-surface")
  await surface.waitFor({ timeout: 20_000 })
  await surface.focus()
  for (let i = 0; i < 24; i++) {
    // textContent, because the sentence is hidden while the sentence strip shows.
    const text = (await page.locator("#demo .cr-sentence").textContent().catch(() => "")) ?? ""
    if (text.includes("There is no AI anywhere")) break
    await page.keyboard.press("ArrowRight")
    await page.waitForTimeout(60)
  }
  const reached = (await page.locator("#demo .cr-sentence").textContent().catch(() => "")) ?? ""
  assert(reached.includes("There is no AI anywhere"), `did not reach the long sentence: "${reached.slice(0, 60)}"`)
  // The sentence strip covers the hints for a moment after a step.
  await page.waitForTimeout(1300)
  await page.keyboard.press("Period")
  await page.keyboard.press("Period")
  await page.keyboard.press("Period")
  await page.waitForTimeout(300)
}

async function closeReader(page: Page): Promise<void> {
  await page.keyboard.press("Escape")
  await page.locator(".clench-reader").waitFor({ state: "detached" })
}

/** Whether the reader is playing, from its root's state attribute. */
async function isPlaying(page: Page): Promise<boolean> {
  return page.locator(".clench-reader").evaluate((el) => (el as HTMLElement).dataset.playing !== undefined)
}

async function wordIndex(page: Page): Promise<number> {
  return Number(await page.locator(".clench-reader .cr-word").getAttribute("data-index"))
}

/** The landing page at the site root: it renders, its demo reads, and it hands over to the reader. */
async function landing(browser: Browser, site: string): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  const page = await context.newPage()
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const thirdParty: string[] = []
  const origin = new URL(site).origin
  page.on("request", (r) => {
    const u = new URL(r.url())
    if (u.origin !== origin && u.protocol.startsWith("http")) thirdParty.push(r.url())
  })
  const word = () => page.locator("#demo .word").innerText()

  await check("landing: headline, and the poster font is served with the page", async () => {
    await page.goto(site)
    const heading = (await page.getByRole("heading", { level: 1 }).innerText()).replace(/\s+/g, " ")
    assert(/read it yourself, meat bag\./i.test(heading), heading)
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check('40px "Anton"') && document.fonts.check('16px "IBM Plex Sans"')
    })
    assert(loaded, "Anton or IBM Plex Sans did not load")
    await shot(page, "20-landing")
    if (shots) await page.screenshot({ path: join(shots, "21-landing-full.png"), fullPage: true })
  })

  const mascotLevel = () => page.locator("#mascot .rig").evaluate((el) => el.className.match(/lvl-(\w+)/)?.[1])
  const untilLevel = (level: string) =>
    page.waitForFunction((want) => document.querySelector("#mascot .rig")?.classList.contains(`lvl-${want}`), level, { timeout: 6000 })

  await check("landing mascot: no effort dashes; it tenses on hover, strains harder while pressed, is spent, then recovers", async () => {
    await page.evaluate(() => window.scrollTo(0, 0))
    assert((await page.locator('img[src*="effort"]').count()) === 0, "the effort dashes are still on the page")
    assert((await page.locator("#mascot .rig img").count()) >= 17, "the mascot's layers are missing")
    const broken = await page.locator("#mascot img").evaluateAll((imgs) => imgs.filter((i) => !(i as HTMLImageElement).naturalWidth).length)
    assert(broken === 0, `${broken} mascot layers did not load`)
    assert((await mascotLevel()) === "2", `at rest the mascot is at level ${await mascotLevel()}`)
    const box = (await page.locator("#mascot").boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await untilLevel("3")
    await shot(page, "27-landing-mascot-hover")
    await page.mouse.down()
    await untilLevel("4")
    await untilLevel("5")
    if (shots) await page.screenshot({ path: join(shots, "28-landing-mascot-meltdown.png") })
    await page.mouse.up()
    await untilLevel("spent")
    if (shots) {
      await page.waitForTimeout(700)
      await page.screenshot({ path: join(shots, "29-landing-mascot-spent.png") })
    }
    await page.mouse.move(4, 4)
    await untilLevel("2")
  })

  const demo = page.locator("#demo .clench-reader")
  const speedLine = async () => Number((await demo.locator(".cr-speed-line").innerText()).match(/(\d+) wpm/)?.[1])

  await check("landing demo: it is the reader, paused on its first word with the sentence shown", async () => {
    await page.locator("#demo").scrollIntoViewIfNeeded()
    await demo.locator(".cr-surface").waitFor({ timeout: 20_000 })
    assert((await page.locator("#demo-still").count()) === 0, "the still word was left in place")
    await page.waitForTimeout(800)
    assert(!(await isPlaying(page)), "the demo started reading by itself")
    const hint = (await demo.locator(".cr-hint-main").innerText()).replace(/\s+/g, " ")
    assert(hint.includes("Hold the mouse button here to read"), hint)
    assert((await speedLine()) === 480, `speed line says ${await speedLine()} wpm`)
    await shot(page, "23-landing-demo-paused")
    return hint
  })

  await check("landing demo: the wheel scrolls the page while it is paused", async () => {
    const box = (await demo.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    const before = await page.evaluate(() => window.scrollY)
    await page.mouse.wheel(0, 120)
    await page.waitForTimeout(300)
    const after = await page.evaluate(() => window.scrollY)
    assert(after > before, `scrollY stayed at ${after}`)
    assert((await speedLine()) === 480, "the wheel changed the speed while paused")
    await page.mouse.wheel(0, -120)
    await page.waitForTimeout(300)
  })

  await check("landing demo: holding the mouse reads, dragging up goes faster, letting go pauses, then Space reads", async () => {
    const box = (await demo.boundingBox())!
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
    await page.waitForTimeout(900)
    assert((await mascotLevel()) === "3", `while the demo reads at 480 wpm the mascot is at level ${await mascotLevel()}`)
    await shot(page, "24-landing-demo-reading")
    await page.mouse.move(x, y - 90, { steps: 9 })
    await page.waitForTimeout(200)
    if (shots) await page.screenshot({ path: join(shots, "25-landing-demo-speed.png") })
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined)
    const index = await wordIndex(page)
    assert(index > 0, "no word went by while the mouse was held")
    // The hints come back 450 ms after a pause.
    await page.waitForTimeout(700)
    const wpm = await speedLine()
    assert(wpm > 480, `dragging up left the speed at ${wpm} wpm`)
    const hint = (await demo.locator(".cr-hint-main").innerText()).replace(/\s+/g, " ")
    assert(/Hold Space to read/.test(hint), hint)
    await page.keyboard.down("Space")
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
    await page.waitForTimeout(500)
    await page.keyboard.up("Space")
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined)
    assert((await wordIndex(page)) > index, "Space did not read on")
    return `${index} words by mouse, ${wpm} wpm after the drag`
  })

  await check("landing demo: a long sentence stays clear of the hints, at desktop width and in a narrow window", async () => {
    await toLongSentence(page)
    const wide = await sentenceClearOfHints(page)
    await shot(page, "30-landing-demo-long-sentence")
    await page.setViewportSize({ width: 565, height: 888 })
    await page.waitForTimeout(400)
    await page.locator("#demo").scrollIntoViewIfNeeded()
    const narrow = await sentenceClearOfHints(page)
    if (shots) await page.screenshot({ path: join(shots, "31-landing-demo-long-sentence-narrow.png") })
    await page.setViewportSize({ width: 1280, height: 860 })
    return `wide ${wide}; narrow ${narrow}`
  })

  await check("landing: Anton's licence is served next to the font", async () => {
    const licence = await page.evaluate(async () => (await fetch("fonts/Anton-OFL.txt")).text())
    assert(licence.includes("The Anton Project Authors") && licence.includes("SIL OPEN FONT LICENSE"), licence.slice(0, 80))
  })

  await check("landing: the Terminal card gives the install command, and the script it names is served", async () => {
    const command = await page.locator("#install-command").innerText()
    assert(command === "curl -fsSL https://clench.sethgholson.com/install.sh | sh", command)
    const script = await page.evaluate(async () => (await fetch("install.sh")).text())
    assert(script.startsWith("#!/bin/sh") && script.includes("SHA256SUMS"), script.slice(0, 80))
    const downloads = await page.locator(".host a", { hasText: "download a build" }).getAttribute("href")
    assert(downloads === "https://github.com/sethgho/clench/releases/latest", String(downloads))
  })

  await check("landing: every host is listed with one way to get it, and the Chrome entry is the store's badge linked to the listing", async () => {
    const host = (name: string) => page.locator(".host", { has: page.getByRole("heading", { name, exact: true }) })
    const names = await page.locator(".host h3").allInnerTexts()
    assert(names.join(", ").toLowerCase() === "terminal, web, chrome, iphone, mac", names.join(", "))
    const reader = await host("Web").getByRole("link", { name: "Open the reader" }).getAttribute("href")
    assert(reader === "read/", String(reader))
    for (const name of ["iPhone", "Mac"]) {
      const beta = await host(name).getByRole("link", { name: "Join the beta" }).getAttribute("href")
      assert(/^https:\/\/testflight\.apple\.com\/join\/\w+$/.test(String(beta)), `${name}: ${String(beta)}`)
    }
    const badge = host("Chrome").getByRole("link", { name: "Available in the Chrome Web Store" })
    const listing = await badge.getAttribute("href")
    assert(/^https:\/\/chromewebstore\.google\.com\/detail\/clench\/[a-p]{32}$/.test(String(listing)), String(listing))
    const drawn = await badge.locator("img").evaluate((img: HTMLImageElement) => ({ loaded: img.complete && img.naturalWidth > 0, ratio: img.naturalWidth / img.naturalHeight, shown: img.getBoundingClientRect().width / img.getBoundingClientRect().height }))
    assert(drawn.loaded && Math.abs(drawn.ratio - drawn.shown) < 0.02, JSON.stringify(drawn))
  })

  await check("landing: link previews get a 1200 × 630 picture at an absolute address, and it is served", async () => {
    const image = await page.locator('meta[property="og:image"]').getAttribute("content")
    assert(image === "https://clench.sethgholson.com/og.png", String(image))
    const card = await page.locator('meta[name="twitter:card"]').getAttribute("content")
    assert(card === "summary_large_image", String(card))
    const size = await page.evaluate(async () => {
      const picture = await createImageBitmap(await (await fetch("og.png")).blob())
      return `${picture.width}x${picture.height}`
    })
    assert(size === "1200x630", size)
  })

  await check("landing: the tab icon is the mascot's face at 16, 32 and 48 px, each served at the size it states", async () => {
    const icons = await page.evaluate(() => Promise.all([...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')].map(async (link) => {
      const picture = await createImageBitmap(await (await fetch(link.href)).blob())
      return `${link.getAttribute("href")} ${link.sizes.value} ${picture.width}x${picture.height}`
    })))
    const expected = [16, 32, 48].map((n) => `./icons/face-${n}.png ${n}x${n} ${n}x${n}`)
    assert(icons.join(", ") === expected.join(", "), icons.join(", "))
  })

  await check("landing: the footer leads to the privacy page, which names the extension and the Limited Use policy", async () => {
    const privacy = await page.context().newPage()
    await privacy.goto(new URL(String(await page.locator(".closing a", { hasText: "Privacy" }).getAttribute("href")), site).href)
    const text = (await privacy.locator("main").innerText()).replace(/\s+/g, " ")
    assert(/^privacy/i.test(text) && /the chrome extension/i.test(text) && text.includes("Limited Use requirements"), text.slice(0, 120))
    assert((await privacy.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "the privacy page scrolls sideways")
    await privacy.close()
  })

  await check("landing: Read something now opens the reader", async () => {
    await page.getByRole("link", { name: "Read something now" }).first().click()
    await page.waitForURL(`${site}read/`)
    await engineReady(page)
  })

  await check("landing: a link that carries something to read is sent on to the reader", async () => {
    await page.goto(`${site}#text=${encodeURIComponent("Read the post yourself. It is short and honest.")}`)
    await page.waitForURL((url) => url.pathname.endsWith("/read/"))
    await page.locator(".clench-reader .cr-title").waitFor({ timeout: 20_000 })
    assert((await readyText(page)).includes("9 words"), await readyText(page))
  })

  await check("landing: no requests to third parties and no page errors", async () => {
    assert(thirdParty.length === 0, `third-party requests: ${thirdParty.join(", ")}`)
    assert(errors.length === 0, `page errors: ${errors.join("; ")}`)
  })
  await context.close()

  for (const width of [375, 320]) {
    const mobile = await browser.newContext({ viewport: { width, height: 812 }, hasTouch: true, isMobile: true })
    const m = await mobile.newPage()
    await check(`landing mobile ${width}×812: no horizontal scroll, touch targets at least 44px`, async () => {
      await m.goto(site)
      await m.locator("#demo").scrollIntoViewIfNeeded()
      const surface = m.locator("#demo .cr-surface")
      await surface.waitFor({ timeout: 20_000 })
      const panning = await surface.evaluate((el) => getComputedStyle(el).touchAction)
      assert(panning === "pan-y", `the demo's surface has touch-action ${panning}, which would trap scrolling`)
      const hint = await m.locator("#demo .cr-hints").innerText()
      assert(/Hold to read/.test(hint) && !/up or down/.test(hint), hint.replace(/\s+/g, " "))
      const a = await noHorizontalScroll(m)
      await sentenceClearOfHints(m)
      if (width === 375 && shots) await m.screenshot({ path: join(shots, "26-landing-demo-mobile.png") })
      const targets = await m.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>("a, button"))
          .filter((el) => el.offsetParent !== null && !el.closest("p.mono"))
          .map((el) => ({ name: el.textContent?.trim(), h: el.getBoundingClientRect().height }))
          .filter((el) => el.h < 44),
      )
      assert(targets.length === 0, `touch targets under 44px: ${JSON.stringify(targets)}`)
      if (width === 375 && shots) await m.screenshot({ path: join(shots, "22-landing-mobile-full.png"), fullPage: true })
      return a
    })
    await mobile.close()
  }

}

async function run(browser: Browser, base: string): Promise<void> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: "light" })
  const page = await context.newPage()
  const errors: string[] = []
  page.on("pageerror", (e) => errors.push(e.message))
  const thirdParty: string[] = []
  const origin = new URL(base).origin
  page.on("request", (r) => {
    const u = new URL(r.url())
    if (u.origin !== origin && !r.url().startsWith(RAW_MD) && !r.url().startsWith(CORS_BLOCKED) && u.protocol.startsWith("http")) thirdParty.push(r.url())
  })

  await check("loads and the engine starts", async () => {
    await page.goto(base)
    await engineReady(page)
    await shot(page, "01-input")
  })

  await check("pasted HTML: ready screen with title, word count and not-read line", async () => {
    await pasteAndRead(page, fixture)
    const text = await readyText(page)
    assert(text.includes("Smart People Who Give a Shit Use Tools"), `title missing: ${text.slice(0, 120)}`)
    assert(/1,815 words/.test(text), `word count missing: ${text}`)
    assert(text.includes("not read: 1 caption"), `not-read line missing: ${text}`)
    await shot(page, "02-ready")
    return text.match(/1,815 words.*?wpm/)?.[0]?.trim()
  })

  let pivotSpread = 0
  await check("Read now opens the reader paused; by default a tap of Space does not keep reading", async () => {
    await page.getByRole("button", { name: /Read now/ }).click()
    await page.locator(".clench-reader .cr-surface").waitFor()
    assert(!(await isPlaying(page)), "playing before any key")
    await page.locator(".clench-reader .cr-sentence").waitFor()
    await shot(page, "03-paused")
    await page.keyboard.press(" ")
    await page.waitForTimeout(400)
    assert(!(await isPlaying(page)), "a tap of Space latched reading in the default hold mode")
  })

  await check("holding Space reads, and the pivot stays put", async () => {
    await page.keyboard.down(" ")
    const samples: Array<{ index: number; x: number; word: string }> = []
    const end = Date.now() + 3000
    while (Date.now() < end) {
      samples.push(
        await page.evaluate(() => {
          const pivot = document.querySelector(".clench-reader .cr-pivot")!.getBoundingClientRect()
          const word = document.querySelector<HTMLElement>(".clench-reader .cr-word")!
          return { index: Number(word.dataset.index), x: pivot.left + pivot.width / 2, word: word.textContent ?? "" }
        }),
      )
      await page.waitForTimeout(90)
    }
    const indices = new Set(samples.map((s) => s.index))
    assert(indices.size >= 8, `only ${indices.size} distinct words in 3 s`)
    const xs = samples.map((s) => s.x)
    pivotSpread = Math.max(...xs) - Math.min(...xs)
    assert(pivotSpread <= 1, `pivot centres spread over ${pivotSpread.toFixed(2)}px`)
    const centre = await page.evaluate(() => window.innerWidth / 2)
    assert(Math.abs(xs[0]! - centre) <= 1, `pivot at ${xs[0]} but the centre is ${centre}`)
    await shot(page, "04-reading")
    await page.keyboard.up(" ")
    return `${indices.size} words, last index ${Math.max(...indices)}, pivot spread ${pivotSpread.toFixed(2)}px, words like "${samples.at(-1)!.word}"`
  })

  await check("letting go of Space pauses and shows the sentence with the word in ink", async () => {
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined)
    const current = ((await page.locator(".clench-reader .cr-sentence .cr-current").textContent()) ?? "").trim()
    const word = ((await page.locator(".clench-reader .cr-word").textContent()) ?? "").trim()
    assert(current === word, `sentence marks "${current}" but showing "${word}"`)
    const sentence = (await page.locator(".clench-reader .cr-sentence").textContent()) ?? ""
    assert(sentence.length > current.length, "no surrounding sentence")
    await page.waitForTimeout(600)
    return `"${current}" in a ${sentence.length}-character sentence, ${await sentenceClearOfHints(page)}`
  })

  await check("holding Space reads and letting go pauses", async () => {
    const before = await wordIndex(page)
    await page.keyboard.down(" ")
    await page.waitForTimeout(800)
    assert(await isPlaying(page), "not playing while Space is held")
    await page.keyboard.up(" ")
    await page.waitForTimeout(50)
    assert(!(await isPlaying(page)), "still playing after Space was released")
    const after = await wordIndex(page)
    assert(after > before, `index ${before} -> ${after}`)
    return `${after - before} words while held`
  })

  await check("holding the mouse button reads, dragging up raises the speed on the tape", async () => {
    const surface = await page.locator(".clench-reader .cr-surface").boundingBox()
    assert(surface, "no surface")
    const x = surface.x + surface.width / 2
    const y = surface.y + surface.height / 2
    const wpm = () => page.locator(".clench-reader .cr-dial-value b").innerText().then(Number)
    const start = await wpm()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.waitForTimeout(400)
    assert(await isPlaying(page), "not playing while the button is held")
    await page.mouse.move(x, y - 30, { steps: 5 })
    const shown = await page.locator(".clench-reader .cr-dial[data-shown]").count()
    const raised = await wpm()
    await page.mouse.up()
    await page.waitForTimeout(50)
    assert(!(await isPlaying(page)), "still playing after the button was released")
    assert(shown === 1, "speed tape not shown during the drag")
    assert(raised === start + 60, `speed ${start} -> ${raised}, expected +60`)
    return `${start} -> ${raised} wpm`
  })

  await check("arrow keys change speed by 10 and step by sentence with the strip", async () => {
    const wpm = () => page.locator(".clench-reader .cr-dial-value b").innerText().then(Number)
    const start = await wpm()
    await page.keyboard.press("ArrowDown")
    assert((await wpm()) === start - 10, "ArrowDown did not slow by 10")
    await page.keyboard.press("ArrowUp")
    const label = page.locator(".clench-reader .cr-strip-label")
    const before = await wordIndex(page)
    await page.keyboard.press("ArrowRight")
    await page.locator(".clench-reader .cr-strip[data-shown]").waitFor()
    assert((await wordIndex(page)) > before, "ArrowRight did not move forward")
    await shot(page, "05-speed-and-strip")
    return (await label.innerText()).trim()
  })

  await check("the document map shows the section and percent on hover and goes there on click", async () => {
    const map = page.getByRole("slider", { name: /Document map/ })
    const box = await map.boundingBox()
    assert(box, "no map")
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 0.75)
    const bubble = page.locator(".clench-reader .cr-bubble")
    await bubble.waitFor()
    const text = (await bubble.innerText()).replace(/\s+/g, " ")
    assert(/\d+%$/.test(text), `bubble was "${text}"`)
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.75)
    const value = Number(await map.getAttribute("aria-valuenow"))
    assert(value >= 60, `map at ${value}% after clicking three quarters down`)
    await page.mouse.move(box.x - 300, box.y + 20)
    await page.keyboard.press("0")
    return `${text}; now ${value}%`
  })

  await check("Space on a focused control activates it instead of reading", async () => {
    await page.getByRole("button", { name: "Settings" }).focus()
    await page.keyboard.press(" ")
    const dialog = page.getByRole("dialog", { name: "Settings" })
    await dialog.waitFor()
    assert(!(await isPlaying(page)), "Space on the Settings button started reading")
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    const focused = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))
    assert(focused === "Settings", `focus went to ${focused}`)
  })

  await check("a key rebound in settings reads, the old key stops, conflicts are refused, hints follow, and it persists", async () => {
    await page.getByRole("button", { name: "Settings" }).click()
    const dialog = page.getByRole("dialog", { name: "Settings" })
    const keys = dialog.getByRole("group", { name: "Keys" })
    await keys.getByRole("button", { name: /^Hold to read: Space/ }).click()
    await page.keyboard.press("ArrowUp")
    const problem = (await keys.getByRole("alert").innerText()).trim()
    assert(/already used for Faster/.test(problem), `conflict message was "${problem}"`)
    await page.keyboard.press("f")
    await keys.getByRole("button", { name: /^Hold to read: F/ }).waitFor()
    await dialog.getByRole("button", { name: "Done" }).click()
    await dialog.waitFor({ state: "detached" })
    await page.locator(".clench-reader .cr-surface").focus()
    await page.keyboard.press(" ")
    await page.keyboard.down(" ")
    await page.waitForTimeout(300)
    assert(!(await isPlaying(page)), "the old Space key still reads")
    await page.keyboard.up(" ")
    await page.keyboard.down("f")
    await page.waitForTimeout(600)
    assert(await isPlaying(page), "the rebound key does not read")
    await page.keyboard.up("f")
    await page.waitForTimeout(50)
    assert(!(await isPlaying(page)), "still playing after the rebound key was released")
    const hint = (await page.locator(".clench-reader .cr-hint-main").textContent()) ?? ""
    assert(/Hold\s+F\s+to read/.test(hint), `hint was "${hint}"`)
    await page.reload()
    await engineReady(page)
    await pasteAndRead(page, fixture)
    await page.getByRole("button", { name: /Read now/ }).click()
    await page.locator(".clench-reader .cr-surface").waitFor()
    await page.keyboard.down("f")
    await page.waitForTimeout(600)
    assert(await isPlaying(page), "the rebound key was not kept after a reload")
    await page.keyboard.up("f")
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Reset all" }).click()
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: /^Hold to read: Space/ }).waitFor()
    await page.keyboard.press("Escape")
  })

  await check("Hold or tap lets a tap of Space keep reading and the next tap stop", async () => {
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("dialog", { name: "Settings" }).getByRole("group", { name: "Reading control" }).getByRole("button", { name: "Hold or tap" }).click()
    await page.keyboard.press("Escape")
    await page.locator(".clench-reader .cr-surface").focus()
    await page.keyboard.press(" ")
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
    await page.keyboard.press(" ")
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined)
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("dialog", { name: "Settings" }).getByRole("group", { name: "Reading control" }).getByRole("button", { name: "Hold", exact: true }).click()
    await page.keyboard.press("Escape")
  })

  await check("hiding the tab pauses", async () => {
    await page.locator(".clench-reader .cr-surface").focus()
    await page.keyboard.down(" ")
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing !== undefined)
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" })
      document.dispatchEvent(new Event("visibilitychange"))
    })
    await page.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined, null, { timeout: 2000 })
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" })
    })
    await page.keyboard.up(" ")
  })

  await check("q closes the reader", async () => {
    await page.locator(".clench-reader .cr-surface").focus()
    await page.keyboard.press("q")
    await page.locator(".clench-reader").waitFor({ state: "detached" })
  })

  await check("Esc closes the reader from the capture card", async () => {
    await pasteAndRead(page, fixture)
    await closeReader(page)
  })

  await check("the page and the reader use the bundled IBM Plex, served from this origin", async () => {
    const fonts = await page.evaluate(async () => {
      await document.fonts.ready
      return { sans: document.fonts.check('16px "IBM Plex Sans"'), mono: document.fonts.check('16px "IBM Plex Mono"') }
    })
    assert(fonts.sans && fonts.mono, JSON.stringify(fonts))
    const loaded = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((e) => e.name)
        .filter((n) => n.endsWith(".woff2"))
        .map((n) => ({ name: n.split("/").pop(), local: new URL(n).origin === location.origin })),
    )
    assert(loaded.length > 0 && loaded.every((f) => f.local), `font files: ${JSON.stringify(loaded)}`)
    const licence = await page.evaluate(async () => (await fetch("../fonts/OFL.txt")).text())
    assert(licence.includes("SIL OPEN FONT LICENSE"), "no OFL next to the fonts")
  })

  await check("picking the file reads it the same way", async () => {
    await page.locator("#file").setInputFiles({ name: "01-iankduncan.html", mimeType: "text/html", buffer: Buffer.from(fixture) })
    await page.locator(".clench-reader .cr-title").waitFor()
    const text = await readyText(page)
    assert(text.includes("Smart People Who Give a Shit Use Tools") && text.includes("1,815 words"), text.slice(0, 160))
    await closeReader(page)
  })

  await check("dropping the file reads it the same way", async () => {
    await page.evaluate((html) => {
      const data = new DataTransfer()
      data.items.add(new File([html], "01-iankduncan.html", { type: "text/html" }))
      window.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, cancelable: true }))
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: data, cancelable: true }))
    }, fixture)
    await page.locator(".clench-reader .cr-title").waitFor()
    const text = await readyText(page)
    assert(text.includes("not read: 1 caption") && text.includes("1,815 words"), text.slice(0, 160))
    await closeReader(page)
  })

  await check("a URL that blocks cross-site reading gets the honest message", async () => {
    await page.locator("#url").fill(CORS_BLOCKED)
    await page.getByRole("button", { name: "Fetch" }).click()
    const alert = page.getByRole("alert")
    await alert.waitFor({ timeout: 20_000 })
    const text = await alert.innerText()
    assert(text.includes("CORS") && text.includes("paste"), text)
    await shot(page, "05-cors")
    return text.slice(0, 90) + "…"
  })

  await check("raw.githubusercontent.com Markdown loads via URL", async () => {
    await page.locator("#url").fill(RAW_MD)
    await page.getByRole("button", { name: "Fetch" }).click()
    await page.locator(".clench-reader .cr-title").waitFor({ timeout: 20_000 })
    const text = await readyText(page)
    assert(/clench/.test(text) && /words/.test(text), text.slice(0, 160))
    await closeReader(page)
    return text.slice(0, 80)
  })

  await check("#text= deep link opens the ready screen", async () => {
    await page.goto(`${base}#text=${encodeURIComponent("Read the post yourself. It is short and honest.")}`)
    await page.locator(".clench-reader .cr-title").waitFor({ timeout: 20_000 })
    const text = await readyText(page)
    assert(text.includes("9 words"), text)
  })

  await check("settings: Dark and a theme apply to the page and the reader, and persist", async () => {
    await page.goto(base)
    await engineReady(page)
    await page.getByRole("button", { name: "Settings" }).click()
    const dialog = page.getByRole("dialog", { name: "Settings" })
    await dialog.getByRole("group", { name: "Appearance" }).getByRole("button", { name: "Dark" }).click()
    await dialog.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Harbor" }).click()
    const appearance = await page.evaluate(() => document.documentElement.dataset.appearance)
    assert(appearance === "dark", `appearance is ${appearance}`)
    const bg = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--cr-bg").trim())
    assert(bg === "#141A26", `background token ${bg}`)
    await shot(page, "07-settings-dark")
    await dialog.getByRole("button", { name: "Done" }).click()
    await page.reload()
    await engineReady(page)
    assert((await page.evaluate(() => document.documentElement.dataset.appearance)) === "dark", "dark did not persist")
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Ember" }).click()
    await page.keyboard.press("Escape")
    await pasteAndRead(page, fixture)
    const reader = await page.locator(".clench-reader").evaluate((el) => ({ a: (el as HTMLElement).dataset.appearance, bg: getComputedStyle(el).backgroundColor }))
    assert(reader.a === "dark" && reader.bg === "rgb(15, 15, 16)", JSON.stringify(reader))
    await shot(page, "08-dark-capture")
    await page.getByRole("button", { name: /Read now/ }).click()
    await page.locator(".clench-reader .cr-sentence").waitFor()
    await shot(page, "09-dark-paused")
    await page.keyboard.press("ArrowUp")
    await page.keyboard.press("ArrowRight")
    await page.waitForTimeout(200)
    await shot(page, "10-dark-speed-and-strip")
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("dialog", { name: "Settings" }).getByRole("group", { name: "Appearance" }).getByRole("button", { name: "System" }).click()
    const back = await page.locator(".clench-reader").evaluate((el) => (el as HTMLElement).dataset.appearance)
    assert(back === "light", `reader appearance after System is ${back}`)
    await page.keyboard.press("Escape")
    await closeReader(page)
  })

  await check("offline reload works after the first visit", async () => {
    await page.goto(base)
    await engineReady(page)
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      if (!navigator.serviceWorker.controller) {
        await new Promise((resolve) => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }))
      }
      return registration.active?.state
    })
    await context.setOffline(true)
    await page.reload()
    await engineReady(page)
    await pasteAndRead(page, fixture)
    const text = await readyText(page)
    await context.setOffline(false)
    assert(text.includes("1,815 words"), text.slice(0, 120))
    await closeReader(page)
  })

  await check("offline, the landing page loads too", async () => {
    await context.setOffline(true)
    try {
      await page.goto(new URL("..", base).href)
      await page.getByRole("heading", { level: 1 }).waitFor()
      await page.locator("#demo .cr-surface").waitFor({ timeout: 20_000 })
    } finally {
      await context.setOffline(false)
    }
  })

  await check("no requests to third parties and no page errors", async () => {
    assert(thirdParty.length === 0, `third-party requests: ${thirdParty.join(", ")}`)
    assert(errors.length === 0, `page errors: ${errors.join("; ")}`)
  })
  await context.close()

  for (const width of [375, 320]) {
    const mobile = await browser.newContext({ viewport: { width, height: 812 }, hasTouch: true, isMobile: true, colorScheme: "dark" })
    const m = await mobile.newPage()
    await check(`mobile ${width}×812: no horizontal scroll on input, capture card, reading and paused; tap to read and to pause`, async () => {
      await m.goto(base)
      await engineReady(m)
      const a = await noHorizontalScroll(m)
      if (width === 375) await shot(m, "11-mobile-input")
      await pasteAndRead(m, fixture)
      await noHorizontalScroll(m)
      if (width === 375) await shot(m, "12-mobile-capture")
      await m.getByRole("button", { name: /Read now/ }).tap()
      await m.locator(".clench-reader .cr-surface").waitFor()
      if (width === 375) await shot(m, "13-mobile-paused")
      await m.locator(".clench-reader .cr-surface").tap()
      await m.waitForTimeout(600)
      assert(!(await isPlaying(m)), "a tap kept reading in the default hold mode")
      await m.getByRole("button", { name: "Settings" }).tap()
      const sheet = m.getByRole("dialog", { name: "Settings" })
      assert((await sheet.getByRole("group", { name: "Keys" }).count()) === 0, "key bindings shown on a touch device")
      await sheet.getByRole("group", { name: "Reading control" }).getByRole("button", { name: "Hold or tap" }).tap()
      await sheet.getByRole("button", { name: "Done" }).tap()
      await sheet.waitFor({ state: "detached" })
      await m.locator(".clench-reader .cr-surface").tap()
      await m.waitForTimeout(1500)
      assert(await isPlaying(m), "a tap did not keep reading in hold or tap mode")
      await noHorizontalScroll(m)
      if (width === 375) await shot(m, "14-mobile-reading")
      await m.locator(".clench-reader .cr-surface").tap()
      await m.waitForFunction(() => document.querySelector<HTMLElement>(".clench-reader")?.dataset.playing === undefined)
      await m.locator(".clench-reader .cr-sentence").waitFor()
      await noHorizontalScroll(m)
      const targets = await m.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>(".clench-reader button, .clench-reader [role=slider]"))
          .filter((b) => b.offsetParent !== null)
          .map((b) => ({ name: b.getAttribute("aria-label") ?? b.textContent, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }))
          .filter((b) => b.w < 44 || b.h < 44),
      )
      assert(targets.length === 0, `touch targets under 44px: ${JSON.stringify(targets)}`)
      return a
    })
    await mobile.close()
  }
}

const target = option("--url")
const local = target ? undefined : await serve(option("--dir") ?? join(root, "apps/web/dist"))
const site = target ?? local!.url
console.log(`checking ${site}`)
const browser = await chromium.launch({ channel: "chrome", headless: !headed })
try {
  await landing(browser, site)
  await run(browser, `${site}read/`)
} finally {
  await browser.close()
  local?.server.close()
}
const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length > 0 ? 1 : 0)
