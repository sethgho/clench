import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { Plugin } from "vite"

/** Ships the IBM Plex licence next to the bundled fonts, as the OFL requires. */
export function fontLicence(): Plugin {
  return {
    name: "clench-font-licence",
    apply: "build",
    generateBundle() {
      this.emitFile({ type: "asset", fileName: "fonts/OFL.txt", source: readFileSync(join(import.meta.dirname, "fonts/OFL.txt")) })
    },
  }
}
