// Refresh browser cache keys from leaves to entry point. Pages serves the
// resulting files directly, without running Node or a build on the server.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

export function versionedFiles() {
  const files = new Map()
  function visit(name) {
    if (files.has(name)) return files.get(name)
    const source = readFileSync(new URL(name, import.meta.url), 'utf8')
    const updated = source.replace(
      /(["'])\.\/([\w-]+\.(?:m?js|css|svg))(?:\?v=[a-f0-9]+)?\1/g,
      (_, quote, dependency) => {
        const { hash } = visit(dependency)
        return quote + './' + dependency + '?v=' + hash + quote
      }
    )
    const hash = createHash('sha256').update(updated).digest('hex').slice(0, 12)
    files.set(name, { source, updated, hash })
    return files.get(name)
  }
  visit('index.html')
  return files
}

if (process.argv.includes('--write')) {
  for (const [name, { source, updated }] of versionedFiles()) {
    if (source !== updated) writeFileSync(new URL(name, import.meta.url), updated)
  }
}
