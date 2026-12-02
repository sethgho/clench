import { expect, test } from "bun:test"
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { check, isSemver, readVersions, setVersion } from "./version.ts"

const repo = join(import.meta.dirname, "..")

function copyOfRepoMetadata(): string {
  const dir = mkdtempSync(join(tmpdir(), "clench-version-"))
  for (const file of ["Cargo.toml", "Cargo.lock", "package.json", "apps/apple/project.yml"]) {
    cpSync(join(repo, file), join(dir, file), { recursive: true })
  }
  for (const pkg of ["apps/extension", "apps/tui", "apps/web", "packages/host", "packages/reader-web"]) {
    cpSync(join(repo, pkg, "package.json"), join(dir, pkg, "package.json"), { recursive: true })
  }
  return dir
}

test("accepts only strict MAJOR.MINOR.PATCH", () => {
  for (const ok of ["0.1.0", "1.20.300"]) expect(isSemver(ok)).toBe(true)
  for (const bad of ["1", "1.2", "1.2.3-beta.1", "1.2.3+4", "01.2.3", "v1.2.3", "1.2.3.4", ""]) expect(isSemver(bad)).toBe(false)
})

test("the repository's copies agree", () => {
  expect(check(repo)).toEqual([])
})

test("set rewrites every copy and check passes afterwards", () => {
  const dir = copyOfRepoMetadata()
  // Cargo.lock is refreshed by cargo, not by setVersion.
  writeFileSync(join(dir, "Cargo.lock"), readFileSync(join(dir, "Cargo.lock"), "utf8").replaceAll(/(name = "clench-[^"]+"\nversion = ")[^"]+/g, "$10.2.0"))
  setVersion(dir, "0.2.0")
  expect(readVersions(dir).every((e) => e.version === "0.2.0")).toBe(true)
  expect(readVersions(dir).length).toBeGreaterThanOrEqual(7)
  expect(check(dir)).toEqual([])
})

test("check reports a disagreeing copy and set rejects a suffix", () => {
  const dir = copyOfRepoMetadata()
  const path = join(dir, "apps/web/package.json")
  writeFileSync(path, readFileSync(path, "utf8").replace(/"version": "[^"]+"/, '"version": "0.0.9"'))
  expect(check(dir).join("\n")).toContain("apps/web/package.json: 0.0.9")
  expect(() => setVersion(dir, "1.0.0-rc.1")).toThrow()
})
