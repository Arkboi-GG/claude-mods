import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Bench, Crab, Stage } from '../types'

// Every session keeps its own crabs: the value is a map keyed by the session id.
const crabsAtom = atom({ plugin: 'agent-crabs', key: 'crabs' } as const, {} as Record<string, Record<string, Crab>>)

async function sid($: any): Promise<string> {
  try {
    return String(await $.session.id())
  } catch {
    return 'main'
  }
}
const tickAtom = atom({ plugin: 'agent-crabs', key: 'tick' } as const, 0)

// The agents this PC uses most, and which of them are working now. task-progress reads this to draw the bench of
// sleeping crabs next to the usage bars: a crab leaves the bench while its agent works.
const benchAtom = atom({ plugin: 'agent-crabs', key: 'bench' } as const, {} as Record<string, Bench>)

const BENCH_SIZE = 7

// How many times each named agent was invoked on this PC (kept across sessions): { 'olivia': { name: 'Olivia', uses: 12 } }.
async function loadUses($: any): Promise<Record<string, { name: string; uses: number }>> {
  try {
    const raw = await $.store.get('uses')
    return raw && typeof raw === 'object' ? (raw as Record<string, { name: string; uses: number }>) : {}
  } catch {
    return {}
  }
}

async function countUse($: any, name: string): Promise<Record<string, { name: string; uses: number }>> {
  const uses = await loadUses($)
  const key = name.toLowerCase()
  uses[key] = { name: uses[key]?.name ?? name, uses: (uses[key]?.uses ?? 0) + 1 }
  try {
    await $.store.set('uses', uses)
  } catch {
    // the count is a nicety: keep going without it
  }
  return uses
}

const ORANGE = '#fb923c'

// Pixel art. The crab is a 16 x 11 grid; every letter is a colour in PALETTE, a dot is empty.
const W = 16
const H = 11
const SCALE = 2

const PALETTE: Record<string, string> = {
  o: '#e2724a', // body
  d: '#b4512f', // legs
  c: '#f4977a', // claws
  w: '#ffffff',
  k: '#1a1a1a',
  R: '#dc2626',
  B: '#3b82f6',
  b: '#3b82f6',
  g: '#9ca3af',
  N: '#1e3a8a',
  K: '#1f2937',
  Y: '#facc15',
  y: '#facc15',
  h: '#94a3b8',
  l: '#67e8f9',
  T: '#b08968',
}

// The grey a failed crab turns.
const GREY: Record<string, string> = { o: '#6b7280', d: '#4b5563', c: '#9ca3af' }

type Rows = Record<number, string>

const BODY: Rows = {
  4: '..oooooooooooo..',
  5: '.oowkooooowkooo.',
  6: '.oowwooooowwooo.',
  7: '.oooooooooooooo.',
  8: '..oooooooooooo..',
}

const LEGS: Rows[] = [
  { 9: '..d.d.d..d.d.d..', 10: '.d.d.d....d.d.d.' },
  { 9: '.d.d.d....d.d.d.', 10: '..d.d.d..d.d.d..' },
]

const CLAW_LEFT_UP: Rows = { 1: 'c.c.............', 2: 'ccc.............', 3: '.c..............', 4: '.c..............' }
const CLAW_RIGHT_UP: Rows = { 1: '.............c.c', 2: '.............ccc', 3: '..............c.', 4: '..............c.' }
const CLAW_LEFT_DOWN: Rows = { 5: 'c.c.............', 6: 'ccc.............', 7: '.c..............' }
const CLAW_RIGHT_DOWN: Rows = { 5: '.............c.c', 6: '.............ccc', 7: '..............c.' }

const OUTFITS: Record<string, Rows> = {
  plain: {},
  beret: { 1: '........R.......', 2: '.....RRRRRR.....', 3: '....RRRRRRRR....' },
  hoodie: { 2: '.....BBBBBB.....', 3: '....BBBBBBBB....', 7: '.....gggggg.....', 8: '.....gggggg.....' },
  postman: { 2: '.....NNNNNN.....', 3: '...NNNNNNNNNN...', 7: '......wwww......', 8: '......wddw......' },
  grad: { 2: '..KKKKKKKKKKKK..', 3: '.....KKKKKK.Y...', 4: '............Y...' },
  headset: { 2: '.....hhhhhh.....', 3: '....h......h....', 4: '...h........h...', 5: '...h........h...' },
  magnifier: {
    2: '......TTTT......',
    3: '.....TTTTTT.....',
    6: '.......ll.......',
    7: '......l..l......',
    8: '......l..l......',
    9: '.......ll.......',
    10: '..........T.....',
  },
  megaphone: { 7: '...........yy...', 8: '...........yyy..', 9: '............yyy.' },
  hardhat: { 1: '.......YY.......', 2: '.....YYYYYY.....', 3: '...YYYYYYYYYY...', 7: '..........bb....', 8: '..........bw....' },
  explorer: { 1: '......TTTT......', 2: '.....TTTTTT.....', 3: '...TTTTTTTTTT...' },
}

// Agent name (lowercase) or agent type to outfit. Anything else gets a plain crab.
const DEFAULT_OUTFITS: Record<string, string> = {
  olivia: 'beret',
  jack: 'hoodie',
  achilles: 'postman',
  dexter: 'grad',
  erica: 'headset',
  paul: 'magnifier',
  joanne: 'megaphone',
  simon: 'hardhat',
  explore: 'explorer',
  plan: 'hardhat',
}

// One crab as an SVG: claws alternate with the frame, both raised when it has finished.
function crabSvg(outfit: string, frame: number, state: Crab['state']): string {
  const grid: string[][] = Array.from({ length: H }, () => Array(W).fill('.'))
  const paint = (rows: Rows) => {
    for (const [y, row] of Object.entries(rows)) {
      for (let x = 0; x < W; x++) if (row[x] && row[x] !== '.') grid[Number(y)][x] = row[x]
    }
  }
  paint(BODY)
  paint(LEGS[frame % 2])
  if (state === 'done') {
    paint(CLAW_LEFT_UP)
    paint(CLAW_RIGHT_UP)
  } else if (frame % 2 === 0) {
    paint(CLAW_LEFT_UP)
    paint(CLAW_RIGHT_DOWN)
  } else {
    paint(CLAW_LEFT_DOWN)
    paint(CLAW_RIGHT_UP)
  }
  paint(OUTFITS[outfit] ?? OUTFITS.plain)

  const colour = (ch: string) => (state === 'failed' && GREY[ch] ? GREY[ch] : PALETTE[ch])
  let rects = ''
  for (let y = 0; y < H; y++) {
    let x = 0
    while (x < W) {
      const ch = grid[y][x]
      if (ch === '.' || !PALETTE[ch]) {
        x++
        continue
      }
      let run = 1
      while (x + run < W && grid[y][x + run] === ch) run++
      rects += `<rect x="${x}" y="${y}" width="${run}" height="1" fill="${colour(ch)}"/>`
      x += run
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">${rects}</svg>`
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// What an agent is doing, read from its tool calls. There is no progress figure to read, so
// "wrap" is a guess: it made tool calls, nothing is running, and it has gone quiet, which
// usually means it is composing its final answer.
const WORDS: Record<Stage, string[]> = {
  wake: ['Waking up', 'Stretching claws', 'Finding the keys', 'Yawning'],
  analyze: ['Analyzing', 'Scuttling through files', 'Sniffing around', 'Squinting at the code'],
  cook: ['Cooking', 'Pinching pixels', 'Stirring the pot', 'Seasoning'],
  wrap: ['Wrapping up', 'Tidying shells', 'Polishing claws', 'Plating it up'],
}
const STAGE_COLOUR: Record<Stage, string> = { wake: '#9ca3af', analyze: '#60a5fa', cook: '#fb923c', wrap: '#a78bfa' }
const WRAP_QUIET_MS = 3500
const WORD_EVERY_MS = 3500

// Writing, editing and running things is "cook"; reading and looking things up is "analyze".
const COOKING = /^(Edit|Write|NotebookEdit|Bash|PowerShell)$|^mcp__.*(create|update|delete|set|send|publish|add|write)/i
const kindOf = (tool: string): Stage => (COOKING.test(tool) ? 'cook' : 'analyze')

type Activity = { calls: number; inflight: number; lastAt: number; lastTool: string }

// 'Olivia: rewrite welcome email' -> name Olivia, task 'rewrite welcome email'.
// The brain's router puts the agent's name in front of every named dispatch.
const NAMED = /^([A-Za-z][\w.-]{0,24}):\s+(.+)$/

export const register: Register = (on, options) => {
  const lingerMs = Math.max(1, Number(options.lingerSeconds ?? 6)) * 1000
  const maxShown = Math.max(1, Number(options.maxShown ?? 4))

  const outfits: Record<string, string> = { ...DEFAULT_OUTFITS }
  for (const pair of String(options.outfits ?? '').split(',')) {
    const [name, outfit] = pair.split('=').map(s => s.trim())
    if (name && outfit) outfits[name.toLowerCase()] = outfit
  }

  const describe = (a: { id: string; description: string; type: string }) => {
    const m = a.type === 'general-purpose' ? NAMED.exec(a.description) : null
    const name = m ? m[1] : a.type === 'general-purpose' ? '' : a.type
    const task = m ? m[2] : a.description
    const outfit = outfits[name.toLowerCase()] ?? outfits[a.type.toLowerCase()] ?? 'plain'
    return { id: a.id, name, outfit, task }
  }

  // Crabs that have already left. The engine keeps a finished agent in its list for a while,
  // so without this a crab would come back each time it was cleared away.
  const gone = new Set<string>()

  // Each agent's tool calls, by agent id (a subagent's calls carry its id as `agentId`).
  const activity: Record<string, Activity> = {}

  on('tool.call', async ($, e, next) => {
    const id = (e as { agentId?: string }).agentId
    if (!id) return next(e)
    const a = (activity[id] ??= { calls: 0, inflight: 0, lastAt: 0, lastTool: '' })
    a.calls++
    a.inflight++
    a.lastTool = String(e.tool)
    a.lastAt = await $.clock.now()
    try {
      return await next(e)
    } finally {
      a.inflight = Math.max(0, a.inflight - 1)
      a.lastAt = await $.clock.now()
    }
  })

  const stageOf = (id: string, now: number): Stage => {
    const a = activity[id]
    if (!a || a.calls === 0) return 'wake'
    if (a.inflight === 0 && now - a.lastAt >= WRAP_QUIET_MS) return 'wrap'
    return kindOf(a.lastTool)
  }

  on('session.start', async ($, e, next) => {
    const sessionId = await sid($)
    let uses = await loadUses($)
    // Agents already counted in this session, so a crab that is redrawn is not counted twice.
    const counted = new Set<string>()
    const topAgents = () =>
      Object.values(uses)
        .sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name))
        .slice(0, BENCH_SIZE)
        .map(u => ({ name: u.name, outfit: outfits[u.name.toLowerCase()] ?? 'plain', uses: u.uses }))
    const publish = async (out: Record<string, Crab>) => {
      const bench: Bench = {
        favs: topAgents(),
        busy: Object.values(out)
          .filter(c => c.state === 'running' && c.name)
          .map(c => c.name.toLowerCase()),
      }
      await update($, benchAtom, p => (JSON.stringify(p[sessionId]) === JSON.stringify(bench) ? p : { ...p, [sessionId]: bench }))
    }
    await publish({})
    const poll = async () => {
      try {
        const list = await $.agent.list()
        const now = await $.clock.now()
        const prev = (await read($, crabsAtom))[sessionId] ?? {}
        const out: Record<string, Crab> = {}
        const seen = new Set<string>()
        for (const a of list) {
          if (a.type === 'teammate') continue
          seen.add(a.id)
          const state: Crab['state'] =
            a.status === 'completed' ? 'done' : a.status === 'failed' || a.status === 'killed' ? 'failed' : 'running'
          if (gone.has(a.id)) {
            // Only an agent that runs again (resumed) brings its crab back.
            if (state !== 'running') continue
            gone.delete(a.id)
          }
          const old = prev[a.id]
          const base: Crab = old ?? { ...describe(a), startedAt: now, state }
          if (!old && !counted.has(a.id) && a.type === 'general-purpose' && base.name) {
            counted.add(a.id)
            uses = await countUse($, base.name)
          }
          out[a.id] = {
            ...base,
            state,
            stage: state === 'running' ? stageOf(a.id, now) : undefined,
            endedAt: state === 'running' ? undefined : (old?.endedAt ?? now),
          }
        }
        // An agent the engine has dropped from the list has finished.
        for (const [id, c] of Object.entries(prev)) {
          if (!seen.has(id)) out[id] = c.state === 'running' ? { ...c, state: 'done', endedAt: now } : c
        }
        for (const [id, c] of Object.entries(out)) {
          if (c.endedAt !== undefined && now - c.endedAt > (c.state === 'failed' ? lingerMs * 3 : lingerMs)) {
            delete out[id]
            delete activity[id]
            gone.add(id)
          }
        }
        await update($, crabsAtom, p => (JSON.stringify(p[sessionId] ?? {}) === JSON.stringify(out) ? p : { ...p, [sessionId]: out }))
        await publish(out)
        // Once a second while there are crabs, so claws move and the timers count.
        if (Object.keys(out).length > 0) await update($, tickAtom, n => n + 1)
      } catch {
        // the agent list is not ready: keep what is on screen
      }
    }
    $.clock.every(1000, poll)
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey) return below
    const crabs = Object.values((await read($, crabsAtom))[await sid($)] ?? {}).sort((a, b) => a.startedAt - b.startedAt)
    const tick = await read($, tickAtom)
    if (crabs.length === 0) return below

    const now = await $.clock.now()
    const { Box, Text, Svg } = $.ui.resolve(e)
    const shown = crabs.slice(-maxShown)
    const hidden = crabs.length - shown.length

    const rows = shown.map(c => {
      const label = c.name || 'agent'
      const stamp = mmss((c.endedAt ?? now) - c.startedAt)
      // The stage word changes every few seconds within its stage; the last digit of the
      // id keeps two crabs from saying the same thing at once.
      const stage: Stage = c.stage ?? 'wake'
      const words = WORDS[stage]
      const word = words[(Math.floor((now - c.startedAt) / WORD_EVERY_MS) + c.id.charCodeAt(c.id.length - 1)) % words.length]
      const status =
        c.state === 'running' ? (
          <Box gap={1}>
            {e.props.bodyColumns >= 50 ? <Text color={STAGE_COLOUR[stage]}>{word}…</Text> : null}
            <Text dimColor>{stamp}</Text>
          </Box>
        ) : c.state === 'done' ? (
          <Text color="#22c55e">✓ {stamp}</Text>
        ) : (
          <Text color="#ef4444">✗ failed</Text>
        )
      return (
        <Box paddingX={1} alignItems="center" gap={1}>
          <Box flexShrink={0}>
            <Svg source={crabSvg(c.outfit, tick, c.state)} alt={`${label} crab`} />
          </Box>
          <Box flexShrink={0}>
            <Text bold color={ORANGE}>{label}</Text>
          </Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            <Text dimColor wrap="truncate-end">{c.task}</Text>
          </Box>
          <Box flexShrink={0}>{status}</Box>
        </Box>
      )
    })

    const zone = (
      <Box key="agent-crabs" flexDirection="column">
        {rows}
        {hidden > 0 ? (
          <Box paddingX={1}>
            <Text dimColor>+{hidden} more</Text>
          </Box>
        ) : null}
      </Box>
    )
    return below ? <Box flexDirection="column">{zone}{below}</Box> : zone
  })
}
