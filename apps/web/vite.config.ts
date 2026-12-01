import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { defineConfig, type Plugin } from "vite"
import solid from "vite-plugin-solid"
import { fontLicence } from "../../packages/reader-web/vite-fonts.ts"

const here = import.meta.dirname

function gitCommit(): string {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: here, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || "dev"
  } catch {
    return "dev"
  }
}

const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8")) as { version: string }

/** The site's pages: the landing page at the root, the reader under read/ and the privacy page. */
const PAGES = ["index.html", "read/index.html", "privacy/index.html"]

/** Public files that only link-preview crawlers ask for, so the reader does not keep them for offline use. */
const NOT_PRECACHED = new Set(["og.png"])

function publicFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? publicFiles(path) : [path]
  })
}

/**
 * Emits `sw.js` with every built file and public asset in its precache list
 * and a cache name derived from their contents, so each deploy that changes
 * anything gets a fresh cache and old ones are dropped.
 */
function serviceWorker(): Plugin {
  return {
    name: "clench-service-worker",
    apply: "build",
    // After Vite drops the script chunks that held only a stylesheet, which must not be listed.
    enforce: "post",
    generateBundle(_options, bundle) {
      const hash = createHash("sha256")
      const files: string[] = []
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        files.push(name)
        hash.update(name).update(item.type === "chunk" ? item.code : item.source)
      }
      const pub = join(here, "public")
      for (const path of publicFiles(pub).sort()) {
        const name = relative(pub, path).split("\\").join("/")
        if (NOT_PRECACHED.has(name)) continue
        files.push(name)
        hash.update(name).update(readFileSync(path))
      }
      // The pages are not in the bundle yet at this point. They are cached under
      // their directory address, which is how they are visited, and their
      // source counts towards the cache name.
      for (const page of PAGES) hash.update(page).update(readFileSync(join(here, page)))
      const pages = PAGES.map((page) => `./${page.replace(/index\.html$/, "")}`)
      const template = readFileSync(join(here, "sw.template.js"), "utf8")
      const list = [...pages, ...files.filter((f) => !f.endsWith(".html") && !f.endsWith(".map")).map((f) => `./${f}`)]
      const source = template
        .replace("__CACHE__", `clench-${hash.digest("hex").slice(0, 16)}`)
        .replace("__FILES__", JSON.stringify(list))
      this.emitFile({ type: "asset", fileName: "sw.js", source })
    },
  }
}

/**
 * A row of the reader's map marks for the landing page: mostly short ticks
 * of varying height, with a full-height one every `every` marks. The same
 * seed always gives the same row.
 */
function tickStrip(count: number, seed: number, every: number, height: number): string {
  let out = ""
  for (let i = 0; i < count; i++) {
    seed = (seed * 73 + 31) % 101
    const tall = i % every === 0
    const percent = tall ? 100 : 30 + (seed % 5) * 9
    out += `<i${tall ? ' class="b"' : ""} style="height:${Math.round((percent / 100) * height)}px"></i>`
  }
  return out
}

const STRIPS: Record<string, string> = {
  edge: tickStrip(120, 7, 8, 22),
  map: tickStrip(64, 19, 9, 40),
  speed: tickStrip(33, 5, 4, 30),
}

/** Fills the landing page's `<!--strip:name-->` marks and ships Anton's licence next to the font. */
function landing(): Plugin {
  return {
    name: "clench-landing",
    transformIndexHtml: (html) => html.replace(/<!--strip:(\w+)-->/g, (mark, name: string) => STRIPS[name] ?? mark),
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "fonts/Anton-OFL.txt", source: readFileSync(join(here, "landing/fonts/OFL.txt")) })
    },
  }
}

export default defineConfig({
  root: here,
  base: process.env.CLENCH_BASE ?? "/",
  define: {
    __CLENCH_VERSION__: JSON.stringify(version),
    __CLENCH_COMMIT__: JSON.stringify(process.env.CLENCH_GIT_COMMIT ?? gitCommit()),
  },
  plugins: [solid(), fontLicence(), landing(), serviceWorker()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    assetsInlineLimit: 0,
    rollupOptions: {
      input: PAGES.map((page) => join(here, page)),
    },
  },
})
