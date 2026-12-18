// Publishes the mods of this repo to the company marketplace folder on the cortex share.
// Run after a mod is changed and pushed:   node scripts/publish-to-cortex.mjs
//
// The folder is a plain "directory" marketplace (no git needed). PCs declare it once in settings.json
// (extraKnownMarketplaces) and load the plugins from it in place, so an edit here reaches them at their next session.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEST = process.argv[2] ?? '\\\\192.168.21.201\\cortex\\e-School Brain\\Plugins'
const NAME = 'cortex'
// Only these mods go to colleagues. The developer mods (repo-status, stack-health, preflight, env-guard) stay in the repo.
const PUBLISH = ['task-progress', 'agent-crabs', 'delta-rules', 'dune', 'skins']

// Mirror mods/ (skip anything that is not part of a mod).
function mirror(from, to) {
  fs.mkdirSync(to, { recursive: true })
  const wanted = new Set()
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue
    wanted.add(e.name)
    const a = path.join(from, e.name)
    const b = path.join(to, e.name)
    if (e.isDirectory()) mirror(a, b)
    else fs.copyFileSync(a, b)
  }
  for (const e of fs.readdirSync(to, { withFileTypes: true })) {
    if (!wanted.has(e.name)) fs.rmSync(path.join(to, e.name), { recursive: true, force: true })
  }
}

fs.mkdirSync(path.join(DEST, 'mods'), { recursive: true })
for (const name of PUBLISH) mirror(path.join(repo, 'mods', name), path.join(DEST, 'mods', name))
for (const e of fs.readdirSync(path.join(DEST, 'mods'), { withFileTypes: true })) {
  if (!PUBLISH.includes(e.name)) fs.rmSync(path.join(DEST, 'mods', e.name), { recursive: true, force: true })
}

const manifest = JSON.parse(fs.readFileSync(path.join(repo, '.claude-plugin', 'marketplace.json'), 'utf8'))
manifest.name = NAME
manifest.plugins = manifest.plugins.filter(p => PUBLISH.includes(p.name))
manifest.description = "E-School's Claude Code mods. Declared in each PC's settings, loaded from this folder."
fs.mkdirSync(path.join(DEST, '.claude-plugin'), { recursive: true })
fs.writeFileSync(path.join(DEST, '.claude-plugin', 'marketplace.json'), JSON.stringify(manifest, null, 2) + '\n')

const versions = manifest.plugins.map(p => {
  const j = JSON.parse(fs.readFileSync(path.join(DEST, p.source, '.claude-plugin', 'plugin.json'), 'utf8'))
  return `${p.name} ${j.version}`
})
console.log(`Published to ${DEST} as marketplace "${NAME}":\n  ` + versions.join('\n  '))
