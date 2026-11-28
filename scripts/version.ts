// Release version: one source of truth, `[workspace.package] version` in the
// root Cargo.toml. `set` writes it to every place that carries a copy and
// `check` fails when any copy disagrees.
//
//   bun run version:set 0.2.0
//   bun run version:check
//
// Copies that are derived, not stored: the Rust crates (`version.workspace`),
// the Chrome extension manifest (built from apps/extension/package.json) and
// the TUI's `--version` (reads apps/tui/package.json).
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function isSemver(value: string): boolean {
  return SEMVER.test(value)
}

interface Target {
  label: string
  path: string
  /** Matches the whole version line, capturing the text before and after the version. */
  pattern: RegExp
  /** Which match to use; the first by default. */
  section?: RegExp
}

function packageJsonPaths(root: string): string[] {
  const paths = [join(root, "package.json")]
  for (const group of ["apps", "packages"]) {
    const dir = join(root, group)
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir).sort()) {
      const path = join(dir, name, "package.json")
      if (existsSync(path)) paths.push(path)
    }
  }
  return paths
}

export function targets(root: string): Target[] {
  const found: Target[] = [
    {
      label: "Cargo.toml [workspace.package]",
      path: join(root, "Cargo.toml"),
      pattern: /(\[workspace\.package\][^[]*?\n\s*version\s*=\s*")([^"]*)(")/,
    },
    {
      label: "apps/apple/project.yml MARKETING_VERSION",
      path: join(root, "apps/apple/project.yml"),
      pattern: /(\n\s*MARKETING_VERSION:\s*")([^"]*)(")/,
    },
  ]
  for (const path of packageJsonPaths(root)) {
    if (!/^\s{2}"version"\s*:/m.test(readFileSync(path, "utf8"))) continue
    found.push({
      label: path.slice(root.length + 1),
      path,
      pattern: /(\n {2}"version"\s*:\s*")([^"]*)(")/,
    })
  }
  return found
}

export function readVersions(root: string): Array<{ label: string; version: string | null }> {
  return targets(root).map((t) => {
    const match = t.pattern.exec(readFileSync(t.path, "utf8"))
    return { label: t.label, version: match?.[2] ?? null }
  })
}

/** Versions of the workspace crates recorded in Cargo.lock. */
function lockVersions(root: string): Array<{ label: string; version: string | null }> {
  const path = join(root, "Cargo.lock")
  if (!existsSync(path)) return []
  const text = readFileSync(path, "utf8")
  const names = [...text.matchAll(/\[\[package\]\]\nname = "(clench-[^"]+)"\nversion = "([^"]+)"\n(?!source)/g)]
  return names.map((m) => ({ label: `Cargo.lock ${m[1]}`, version: m[2] ?? null }))
}

export function check(root: string): string[] {
  const entries = [...readVersions(root), ...lockVersions(root)]
  const expected = entries[0]?.version
  const problems: string[] = []
  if (!expected || !isSemver(expected)) problems.push(`Cargo.toml workspace version ${JSON.stringify(expected)} is not MAJOR.MINOR.PATCH`)
  for (const { label, version } of entries) {
    if (version === null) problems.push(`${label}: no version found`)
    else if (version !== expected) problems.push(`${label}: ${version}, expected ${expected}`)
  }
  return problems
}

export function setVersion(root: string, version: string): void {
  if (!isSemver(version)) throw new Error(`"${version}" is not MAJOR.MINOR.PATCH (digits only, no pre-release or build suffix)`)
  for (const t of targets(root)) {
    const text = readFileSync(t.path, "utf8")
    if (!t.pattern.test(text)) throw new Error(`${t.label}: no version found`)
    writeFileSync(t.path, text.replace(t.pattern, `$1${version}$3`))
  }
}

async function main(argv: string[]): Promise<number> {
  const root = join(import.meta.dirname, "..")
  const [command, value] = argv
  if (command === "set") {
    if (!value) {
      console.error("usage: bun run version:set <x.y.z>")
      return 2
    }
    try {
      setVersion(root, value)
    } catch (err) {
      console.error(`version:set: ${err instanceof Error ? err.message : String(err)}`)
      return 1
    }
    // Refresh Cargo.lock's workspace package versions.
    const cargo = Bun.spawnSync(["cargo", "update", "--workspace", "--offline"], { cwd: root, stdout: "ignore", stderr: "pipe" })
    if (cargo.exitCode !== 0) console.error("version:set: could not refresh Cargo.lock; run `cargo update --workspace`")
    console.log(`version set to ${value}; tag the release as v${value}`)
    return check(root).length === 0 ? 0 : 1
  }
  if (command === "check") {
    const problems = check(root)
    for (const p of problems) console.error(`version:check: ${p}`)
    if (problems.length === 0) console.log(`version:check: all copies agree (${readVersions(root)[0]?.version})`)
    return problems.length === 0 ? 0 : 1
  }
  console.error("usage: bun run version:set <x.y.z> | bun run version:check")
  return 2
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)))
