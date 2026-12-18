import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Step, Usage } from '../types'

const steps = atom({ plugin: 'task-progress', key: 'steps' } as const, {} as Record<string, Step[]>)

const stoppedAt = atom({ plugin: 'task-progress', key: 'stoppedAt' } as const, {} as Record<string, number>)
const tick = atom({ plugin: 'task-progress', key: 'tick' } as const, 0)
const usage = atom({ plugin: 'task-progress', key: 'usage' } as const, {} as Record<string, Usage>)

// Every session keeps its own steps, pause time and readings: the values are maps keyed by the session id.
async function sid($: any): Promise<string> {
  try {
    return String(await $.session.id())
  } catch {
    return 'main'
  }
}

// Tells the dev mods that this mod draws their combined row, so they draw nothing themselves.
const claim = atom({ plugin: 'task-progress', key: 'claim' } as const, false)

const NO_USAGE: Usage = { context: null, limits: [] }

async function getSteps($: any): Promise<Step[]> {
  return (await read($, steps))[await sid($)] ?? []
}
async function setSteps($: any, fn: (prev: Step[]) => Step[]) {
  const id = await sid($)
  await update($, steps, p => ({ ...p, [id]: fn(p[id] ?? []) }))
}
async function getStopped($: any): Promise<number> {
  return (await read($, stoppedAt))[await sid($)] ?? 0
}
async function setStopped($: any, fn: () => number) {
  const id = await sid($)
  await update($, stoppedAt, p => ({ ...p, [id]: fn() }))
}
async function getUsage($: any): Promise<Usage> {
  return (await read($, usage))[await sid($)] ?? NO_USAGE
}

const ORANGE = '#f97316'
const TRACK = '#2b2b2b'
const STOPS: Array<[number, number, number]> = [
  [99, 102, 241],
  [168, 85, 247],
  [244, 114, 182],
]

const hex = (c: number[]) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

// Colour at t (0..1) along the gradient.
const grad = (t: number) => {
  const x = Math.min(1, Math.max(0, t)) * (STOPS.length - 1)
  const i = Math.min(STOPS.length - 2, Math.floor(x))
  const f = x - i
  return hex(STOPS[i].map((v, k) => v + (STOPS[i + 1][k] - v) * f))
}

// Marks when each step started, so its block can fill while it runs.
const stamp = (prev: Step[], next: Step[], now: number): Step[] =>
  next.map((s, i) => {
    if (s.status !== 'in_progress') return { content: s.content, status: s.status }
    const was = prev[i]
    return { content: s.content, status: s.status, startedAt: was?.status === 'in_progress' && was.startedAt ? was.startedAt : now }
  })

// Applies one update_plan call (the desktop app's task list) to the steps.
const applyPlan = (prev: Step[], e: Record<string, unknown>): Step[] => {
  if (Array.isArray(e.items)) {
    return (e.items as Array<{ content?: string; status?: Step['status'] }>).map(i => ({
      content: String(i.content ?? ''),
      status: i.status ?? 'pending',
    }))
  }
  const next = prev.map(s => ({ ...s }))
  if (e.advance === true) {
    const cur = next.findIndex(s => s.status === 'in_progress')
    if (cur >= 0) next[cur].status = 'completed'
    const nxt = next.findIndex(s => s.status === 'pending')
    if (nxt >= 0) next[nxt].status = 'in_progress'
  }
  if (Array.isArray(e.done)) {
    for (const n of e.done as number[]) if (next[n - 1]) next[n - 1].status = 'completed'
  }
  if (typeof e.start === 'number' && next[e.start - 1]) next[e.start - 1].status = 'in_progress'
  return next
}

// The dev row: one wrapping line drawn from the readings of repo-status, stack-health, preflight and env-guard. The engine hands
// every mod an opaque handle to what is beneath it, so those mods cannot share a row among themselves; this mod reads their
// state (any plugin may read any value) and draws the row once. A mod that is not installed adds nothing.
const WIDE = 110
const STACK_COLORS = { up: '#22c55e', wait: '#f59e0b', down: '#ef4444' } as const
const CHECK_GLYPH = { idle: '·', running: '…', pass: '✓', fail: '✗' } as const
const CHECK_COLOR = { idle: '#6b7280', running: '#f59e0b', pass: '#22c55e', fail: '#ef4444' } as const

async function devRow($: any, e: any): Promise<any> {
  const id = await sid($)
  const now = await $.clock.now()
  const isWide = e.props.bodyColumns >= WIDE
  const { Box, Text } = $.ui.resolve(e)
  const zones: any[] = []
  const zone = (key: string, node: any) => zones.push(<Box key={key} flexShrink={0}>{node}</Box>)

  try {
    const gate = (await $.state.get({ plugin: 'repo-status', key: 'gate' } as const)).value?.[id] === true
    const repo = (await $.state.get({ plugin: 'repo-status', key: 'repo' } as const)).value?.[id]
    if (gate && repo) {
      const dirty = repo.changed > 0
      const prColor = repo.pr.includes('✗') ? '#ef4444' : repo.pr.includes('…') ? '#f59e0b' : '#22c55e'
      zone('zone-1', (
        <Box gap={2}>
          <Text bold color="#a855f7">{repo.branch}</Text>
          {repo.ahead > 0 || repo.behind > 0 || isWide ? <Text dimColor>↑{repo.ahead} ↓{repo.behind}</Text> : null}
          <Text color={dirty ? '#f59e0b' : '#22c55e'}>{dirty ? `● ${repo.changed} changed` : '✓ clean'}</Text>
          {repo.pr ? <Text color={prColor}>{isWide && repo.prLong ? `${repo.pr.split(' ').slice(0, 2).join(' ')} · ${repo.prLong}` : repo.pr}</Text> : null}
        </Box>
      ))
    }
  } catch {
    // repo-status is not installed
  }

  try {
    const gate = (await $.state.get({ plugin: 'stack-health', key: 'gate' } as const)).value?.[id] === true
    const dots = (await $.state.get({ plugin: 'stack-health', key: 'dots' } as const)).value?.[id] ?? []
    if (gate && dots.length > 0) {
      zone('zone-2', (
        <Box gap={2}>
          {dots.map((d: any) => (
            <Box key={d.name} gap={1}>
              <Text color={STACK_COLORS[d.state as 'up' | 'wait' | 'down']}>●</Text>
              <Text dimColor={d.state === 'up'}>{d.name}</Text>
              {isWide && d.detail ? <Text dimColor>{d.detail}</Text> : null}
            </Box>
          ))}
        </Box>
      ))
    }
  } catch {
    // stack-health is not installed
  }

  try {
    const gate = (await $.state.get({ plugin: 'preflight', key: 'gate' } as const)).value?.[id] === true
    const checks = (await $.state.get({ plugin: 'preflight', key: 'checks' } as const)).value?.[id] ?? []
    if (gate && checks.length > 0) {
      const clock = (at: number) => (at ? new Date(at).toTimeString().slice(0, 5) : '')
      zone('zone-3', (
        <Box gap={2}>
          {checks.map((c: any) => (
            <Box key={c.name} gap={1}>
              <Text color={CHECK_COLOR[c.state as 'idle' | 'running' | 'pass' | 'fail']}>{CHECK_GLYPH[c.state as 'idle' | 'running' | 'pass' | 'fail']}</Text>
              <Text dimColor={c.state === 'pass' || c.state === 'idle'}>{c.name}</Text>
              {c.state === 'fail' ? <Text color="#ef4444">{c.issues}</Text> : null}
              {c.state === 'idle' ? <Text dimColor>not run</Text> : null}
              {isWide && c.at ? <Text dimColor>{clock(c.at)}</Text> : null}
            </Box>
          ))}
        </Box>
      ))
    }
  } catch {
    // preflight is not installed
  }

  try {
    const gate = (await $.state.get({ plugin: 'env-guard', key: 'gate' } as const)).value?.[id] === true
    const touch = (await $.state.get({ plugin: 'env-guard', key: 'touch' } as const)).value?.[id] ?? null
    const isRed = touch !== null && now < touch.until
    // The LOCAL badge only shows in a GitHub repository; a red PROD warning shows anywhere.
    if (isRed || gate) {
      zone('zone-9', (
        <Box gap={1}>
          <Text color={isRed ? '#ef4444' : '#22c55e'} bold>{isRed ? '▲ PROD' : '● LOCAL'}</Text>
          {isRed && touch ? <Text dimColor>{touch.tool} matched "{touch.hit}"</Text> : null}
        </Box>
      ))
    }
  } catch {
    // env-guard is not installed
  }

  if (zones.length === 0) return null
  return (
    <Box key="devrow" paddingX={1} justifyContent="space-between" flexWrap="wrap" columnGap={3}>
      {zones}
    </Box>
  )
}

// 'five_hour' -> '5h', 'seven_day' -> '7d'; any other window keeps its own name.
function limitLabel(kind: string): string {
  const k = kind.toLowerCase()
  if (k.includes('five') || k.includes('5h') || k.includes('5_h')) return '5h'
  if (k.includes('seven') || k.includes('7d') || k.includes('week')) return '7d'
  return k.replace(/_/g, ' ')
}

// Time until a limit resets: minutes under an hour ('42m'), then whole hours ('4h'), then days and hours ('5d 3h').
function timeLeft(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000))
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

// What a limit's window is called next to its time left.
const WINDOW_NAME: Record<string, string> = { '5h': 'session', '7d': 'week' }
// How long each window lasts, to show how much of it has passed.
const WINDOW_MS: Record<string, number> = { '5h': 5 * 3600000, '7d': 7 * 86400000 }

// The idle band: a bar per limit (5-hour session and 7-day week), drawn as one SVG. The bar fills with the share used;
// a limit that knows when it resets shows the time left beside it, otherwise the percentage.
function ringsSvg(meters: Array<{ label: string; percent: number; resetsAt?: number }>, cols: number, now: number) {
  const narrow = cols < 50
  // A chat kept narrow beside a terminal or browser gets shorter bars, so the Compact button stays on the same line; a very narrow one a short bar and no window names.
  const BAR = narrow ? 76 : cols < 80 ? 68 : 116
  const H = 20
  const Y = 5
  let x = 0
  let body = ''
  const alt: string[] = []
  for (const [i, m] of meters.entries()) {
    const pct = Math.max(0, Math.min(100, Math.round(m.percent)))
    const left = m.resetsAt && m.resetsAt > now ? timeLeft(m.resetsAt - now) : null
    // Beside the bar: the time left and the window's name (narrow chat: the time alone); the share used sits inside the bar.
    const big = left ?? ''
    const small = left ? (narrow ? '' : (WINDOW_NAME[m.label] ?? m.label)) : m.label
    const text = `${big} ${small}`.trim()
    const w = Math.ceil(BAR + 10 + text.length * 7.2 + (narrow ? 4 : i < meters.length - 1 ? 6 : 0))
    // Green up to 50%, amber up to 75%, orange up to 90%, red from 91%.
    const color = pct >= 91 ? '#ef4444' : pct > 75 ? '#f97316' : pct > 50 ? '#f59e0b' : '#22c55e'
    const fill = pct === 0 ? 0 : Math.max(H, (BAR * pct) / 100)
    // Pace marker: a tick where the window's own time stands. A fill past the tick means the limit is used faster than time passes.
    const span = WINDOW_MS[m.label]
    const passed = left && span && m.resetsAt ? Math.max(0, Math.min(1, 1 - (m.resetsAt - now) / span)) : null
    const tickX = passed === null ? 0 : x + Math.max(4, Math.min(BAR - 4, BAR * passed))
    body +=
      `<rect x="${x}" y="${Y}" width="${BAR}" height="${H}" rx="${H / 2}" fill="#8b8b9b" fill-opacity=".28"/>` +
      (fill > 0 ? `<rect x="${x}" y="${Y}" width="${fill}" height="${H}" rx="${H / 2}" fill="${color}"/>` : '') +
      (passed === null
        ? ''
        : // A playhead: a line through the bar with a small arrow above and below it.
          `<g fill="#ffffff" stroke="#1f1f1f" stroke-opacity=".55" stroke-width=".7" stroke-linejoin="round">` +
          `<rect x="${tickX - 1}" y="${Y - 2}" width="2" height="${H + 4}" rx="1"/>` +
          `<path d="M${tickX - 4.5} 0.8 L${tickX + 4.5} 0.8 L${tickX} 6.2 Z"/>` +
          `<path d="M${tickX - 4.5} 29.2 L${tickX + 4.5} 29.2 L${tickX} 23.8 Z"/>` +
          `</g>`) +
      `<text x="${x + 10}" y="${Y + H / 2 + 4.2}" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="#ffffff">${pct}%</text>` +
      (text
        ? `<text x="${x + BAR + 10}" y="19.5" font-family="system-ui,sans-serif" font-size="13"><tspan fill="#ffffff" font-weight="600">${big}</tspan>${small ? `<tspan fill="#7c8bd4">${big ? ' ' : ''}${small}</tspan>` : ''}</text>`
        : '')
    alt.push(`${m.label} ${pct}% used${left ? `, resets in ${left}` : ''}${passed === null ? '' : `, ${Math.round(passed * 100)}% of the window has passed`}`)
    x += w
  }
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="30" viewBox="0 0 ${x} 30">${body}</svg>`,
    alt: alt.join(', '),
    width: x,
  }
}

// The bench: the agents this PC uses most (counted by agent-crabs), asleep in the space between the usage bars and the
// Compact button, each with its name. A crab leaves its place while its agent works (agent-crabs draws it in the rows below).
// The pixel art is the same crab as agent-crabs draws, with closed eyes and claws down.
const BENCH_PALETTE: Record<string, string> = {
  o: '#e2724a', d: '#b4512f', c: '#f4977a', w: '#ffffff', k: '#1a1a1a', R: '#dc2626', B: '#3b82f6', b: '#3b82f6',
  g: '#9ca3af', N: '#1e3a8a', K: '#1f2937', Y: '#facc15', y: '#facc15', h: '#94a3b8', l: '#67e8f9', T: '#b08968',
}
const BENCH_BODY: Record<number, string> = {
  3: '...oooooooooo...',
  4: '..oooooooooooo..',
  5: '..oo' + 'kk' + 'oooo' + 'kk' + 'oo' + '..',
  6: '..oooooooooooo..',
  7: '..oooooooooooo..',
  8: '...oooooooooo...',
  9: '..d.d.d..d.d.d..',
  10: '.d.d.d....d.d.d.',
}
const BENCH_CLAWS: Record<number, string> = { 5: 'c.c' + '..........' + 'c.c', 6: 'ccc' + '..........' + 'ccc', 7: '.c' + '............' + 'c.' }
const BENCH_OUTFITS: Record<string, Record<number, string>> = {
  plain: {},
  beret: { 1: '........R.......', 2: '.....RRRRRR.....', 3: '....RRRRRRRR....' },
  hoodie: { 2: '.....BBBBBB.....', 3: '....BBBBBBBB....', 7: '.....gggggg.....', 8: '.....gggggg.....' },
  postman: { 2: '.....NNNNNN.....', 3: '...NNNNNNNNNN...', 7: '......wwww......', 8: '......wddw......' },
  grad: { 2: '..KKKKKKKKKKKK..', 3: '.....KKKKKK.Y...', 4: '............Y...' },
  headset: { 2: '.....hhhhhh.....', 3: '....h......h....', 4: '...h........h...', 5: '...h........h...' },
  magnifier: { 2: '......TTTT......', 3: '.....TTTTTT.....', 6: '.......ll.......', 7: '......l..l......', 8: '......l..l......', 9: '.......ll.......', 10: '..........T.....' },
  megaphone: { 7: '...........yy...', 8: '...........yyy..', 9: '............yyy.' },
  hardhat: { 1: '.......YY.......', 2: '.....YYYYYY.....', 3: '...YYYYYYYYYY...', 7: '..........bb....', 8: '..........bw....' },
  explorer: { 1: '......TTTT......', 2: '.....TTTTTT.....', 3: '...TTTTTTTTTT...' },
}
const BENCH_SLOT = 52
const BENCH_MAX = 5
const BENCH_HEIGHT = 52

// The pixels of one sleeping crab as SVG rects on a 16 x 11 grid.
function sleepingCrab(outfit: string): string {
  const grid: string[][] = Array.from({ length: 11 }, () => Array(16).fill('.'))
  const paint = (rows: Record<number, string>) => {
    for (const [y, row] of Object.entries(rows)) {
      for (let x = 0; x < 16; x++) if (row[x] && row[x] !== '.') grid[Number(y)][x] = row[x]
    }
  }
  paint(BENCH_BODY)
  paint(BENCH_CLAWS)
  paint(BENCH_OUTFITS[outfit] ?? BENCH_OUTFITS.plain)
  let rects = ''
  for (let y = 0; y < 11; y++) {
    let x = 0
    while (x < 16) {
      const ch = grid[y][x]
      if (ch === '.' || !BENCH_PALETTE[ch]) {
        x++
        continue
      }
      let run = 1
      while (x + run < 16 && grid[y][x + run] === ch) run++
      rects += '<rect x="' + x + '" y="' + y + '" width="' + run + '" height="1" fill="' + BENCH_PALETTE[ch] + '"/>'
      x += run
    }
  }
  return rects
}

// One SVG with a slot per favourite; the slot of an agent that is working stays empty. Each sleeping crab has a small
// thought cloud of z's above it and its name below. The size is exact (whole CSS pixels), so the pixels stay square.
function benchSvg(favs: Array<{ name: string; outfit: string }>, busy: string[], n: number) {
  const width = n * BENCH_SLOT
  const height = BENCH_HEIGHT
  let body = ''
  const asleep: string[] = []
  for (let i = 0; i < n; i++) {
    const f = favs[i]
    if (busy.includes(f.name.toLowerCase())) continue
    asleep.push(f.name)
    const cx = i * BENCH_SLOT + BENCH_SLOT / 2
    const label = f.name.length > 8 ? f.name.slice(0, 7) + '…' : f.name
    const cl = cx - 1 // the cloud's left edge
    body +=
      // the crab, pixel for pixel at 2 x 2
      '<g opacity=".9" shape-rendering="crispEdges" transform="translate(' + (cx - 16) + ' 15) scale(2)">' + sleepingCrab(f.outfit) + '</g>' +
      // the thought cloud: three puffs and a base, one soft colour, with two dots leading down to the crab
      '<g fill="#c7cbe6" fill-opacity=".30">' +
      '<circle cx="' + (cl + 7) + '" cy="6" r="4.6"/><circle cx="' + (cl + 14) + '" cy="4.6" r="5"/><circle cx="' + (cl + 20) + '" cy="6.4" r="4.2"/>' +
      '<rect x="' + (cl + 4) + '" y="6" width="20" height="5.6" rx="2.8"/>' +
      '<circle cx="' + (cl + 3) + '" cy="13" r="1.5"/><circle cx="' + (cl + 0.5) + '" cy="15.6" r="1"/>' +
      '</g>' +
      '<g font-family="system-ui,sans-serif" font-weight="700" fill="#e9ebfb">' +
      '<text x="' + (cl + 5) + '" y="9.4" font-size="6">z</text>' +
      '<text x="' + (cl + 10.4) + '" y="9.4" font-size="8">z</text>' +
      '<text x="' + (cl + 16.6) + '" y="9.4" font-size="10">Z</text>' +
      '</g>' +
      '<text x="' + cx + '" y="' + (height - 3.5) + '" text-anchor="middle" font-family="system-ui,sans-serif" font-size="9.5" fill="#a4a9c4">' + label.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text>'
  }
  return {
    source: '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' + body + '</svg>',
    alt: asleep.length ? 'Resting agents: ' + asleep.join(', ') : 'No resting agents',
    width,
    height,
  }
}

// What agent-crabs publishes for this session: the agents used most on this PC, and which are working now.
async function readBench($: any): Promise<{ favs: Array<{ name: string; outfit: string }>; busy: string[] } | null> {
  try {
    const all = (await $.state.get({ plugin: 'agent-crabs', key: 'bench' } as const)).value
    return all?.[await sid($)] ?? null
  } catch {
    return null
  }
}

async function refreshUsage($: any) {
  try {
    const u = await $.session.usage()
    const snap: Usage = {
      context: u.context?.percent ?? null,
      limits: (u.rateLimits ?? []).map((l: any) => {
        const at = l.resetsAt ? Date.parse(String(l.resetsAt)) : NaN
        return { label: limitLabel(String(l.kind)), percent: Number(l.percentUsed), resetsAt: Number.isFinite(at) ? at : undefined }
      }),
    }
    const id = await sid($)
    await update($, usage, p => (JSON.stringify(p[id]) === JSON.stringify(snap) ? p : { ...p, [id]: snap }))
    // The time left changes with the clock, not with the reading: redraw once a minute.
    await update($, tick, n => n + 1)
  } catch {
    // no usage figures yet: keep the last reading
  }
}

// The model's own way to show steps where the host has no task list tool (TodoWrite, update_plan): the mod declares one
// tool and serves it. mcp__task-progress__update_steps takes the whole list each time, like TodoWrite.
const STEPS_TOOL = 'update_steps'
const STEPS_TOOL_FULL = 'mcp__task-progress__update_steps'
const STEPS_TOOL_DESCRIPTION =
  'Shows the person your progress as a bar above the prompt. At the start of any task that takes several steps, call it with the full list of steps (3 to 8, short, imperative), the first one in_progress and the rest pending. The steps must be real phases of the work that happen one after another, not labels over one batch of edits. Call it again, with the whole list, at every real change: when a step finishes, mark it completed and the next one in_progress before you start that next one. Never mark several steps completed in one call, and never finish with one call that completes everything. Skip it for a one-step answer or a quick question.'

// What the Compact button asks the summary to keep, so work carries on in the same thread.
const DEFAULT_COMPACT_FOCUS =
  'Keep what is needed to carry on the same topic without re-explaining: the current goal and where we stand, ' +
  'decisions made and why, files and paths touched, exact names, values and commands that matter, ' +
  'problems hit and how they were fixed, open questions and the next steps. Drop chatter and dead ends.'

export const register: Register = (on, options) => {
  const compactFocus = String(options.compactInstructions ?? '').trim() || DEFAULT_COMPACT_FOCUS

  on('session.start', async ($, e, next) => {
    $.ui.toast('task-progress loaded')
    await update($, claim, () => true)
    try {
      await $.tool.register({
        name: STEPS_TOOL,
        description: STEPS_TOOL_DESCRIPTION,
        isDeferred: false,
        inputSchema: {
          type: 'object',
          properties: {
            steps: {
              type: 'array',
              description: 'The whole list of steps, in order. Replaces the list shown now.',
              items: {
                type: 'object',
                properties: {
                  content: { type: 'string', description: 'The step, short and imperative.' },
                  status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
                },
                required: ['content', 'status'],
              },
            },
          },
          required: ['steps'],
        },
      })
    } catch {
      // A host without tool registration still gets the bar from TodoWrite or update_plan.
    }
    await refreshUsage($)
    $.clock.every(60000, () => refreshUsage($))
    // Once a second while a step runs, so its block keeps filling.
    $.clock.every(1000, async () => {
      const list = await getSteps($)
      if (list.some(st => st.status === 'in_progress') && (await getStopped($)) === 0) await update($, tick, n => n + 1)
    })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    await refreshUsage($)
    const list = await getSteps($)
    const isOpen = list.length > 0 && list.some(st => st.status !== 'completed')
    await setStopped($, () => 0)
    if (isOpen) {
      const at = await $.clock.now()
      await setStopped($, () => at)
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await setSteps($, () => [])
    await setStopped($, () => 0)
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const now = await $.clock.now()
    if (e.tool === 'TodoWrite') {
      const todos = (e as { todos?: Step[] }).todos ?? []
      await setSteps($, prev => stamp(prev, todos, now))
    } else if (e.tool === 'mcp__ccd_turn__update_plan') {
      await setSteps($, prev => stamp(prev, applyPlan(prev, e as Record<string, unknown>), now))
    } else if (e.tool === 'mcp__ccd_turn__wrap_up') {
      await setSteps($, prev => prev.map(s => ({ content: s.content, status: 'completed' as const })))
    }
    return next(e)
  })

  on('tool.call', { tool: STEPS_TOOL_FULL }, async ($, e, next) => {
    const raw = (e as { steps?: Array<{ content?: unknown; status?: unknown }> }).steps
    if (!Array.isArray(raw)) return { deny: 'steps must be a list of { content, status }.' }
    const now = await $.clock.now()
    const list: Step[] = raw.map(i => ({
      content: String(i.content ?? ''),
      status: i.status === 'in_progress' || i.status === 'completed' ? i.status : 'pending',
    }))
    // Steps that became completed in this one call. Two or more at once means the list was kept for show and ticked off in a
    // batch, so the bar jumps instead of following the work: say so in the result, where the model reads it, and still accept it.
    const before = await getSteps($)
    const alreadyDone = new Set(before.filter(st => st.status === 'completed').map(st => st.content))
    const justDone = list.filter(st => st.status === 'completed' && !alreadyDone.has(st.content)).length
    await setSteps($, prev => stamp(prev, list, now))
    if (justDone >= 2) {
      return {
        result:
          'Steps updated, but ' + justDone + ' steps were completed in this one call, so the bar jumped instead of following your work. Update the list when each step really finishes: mark it completed and the next one in_progress, then do that step. Make the steps phases that happen one after another.',
      }
    }
    return { result: 'Steps updated.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    // The claim is also made here: a session that started before this mod loaded, or was cleared, never ran session.start.
    if (!(await read($, claim))) await update($, claim, () => true)
    const list = await getSteps($)
    const dev = e.props.hasSurvey ? null : await devRow($, e)
    // Only while Claude works: then the bar stands in for the other stats bands,
    // keeping just the dev row; when the turn ends they come back.
    if (e.props.hasSurvey) return below

    const isOpen = list.length > 0 && list.some(st => st.status !== 'completed')
    // Paused: the turn ended with steps still open, so the bar stays, in amber.
    const isPaused = !e.props.isWorking && isOpen

    if (list.length === 0 || (!e.props.isWorking && !isPaused)) {
      // Idle: the usage rings, with a Compact button on the right.
      const u = await getUsage($)
      await read($, tick)
      const idleNow = await $.clock.now()
      const meters = u.limits
      const { Box, Button, Svg, Text } = $.ui.resolve(e)
      if (meters.length === 0) {
        // No usage figures yet (they come with the first reply of a session): the bench of sleeping favourites already shows.
        const waitData = e.props.bodyColumns >= 90 ? await readBench($) : null
        const waitSlots = waitData ? Math.max(0, Math.min(BENCH_MAX, waitData.favs.length, Math.floor((e.props.bodyColumns * 8 - 330) / BENCH_SLOT))) : 0
        const waitBench = waitData && waitSlots > 0 ? benchSvg(waitData.favs, waitData.busy, waitSlots) : null
        const wait = (
          <Box paddingX={1} alignItems="center" justifyContent="space-between">
            <Text dimColor>usage: waiting for the first reading</Text>
            {waitBench ? (
              <Box flexShrink={0}>
                <Svg source={waitBench.source} alt={waitBench.alt} width={waitBench.width} height={waitBench.height} />
              </Box>
            ) : null}
          </Box>
        )
        return <Box flexDirection="column">{wait}{below}{dev}</Box>
      }
      const rings = ringsSvg(meters, e.props.bodyColumns, idleNow)
      // The bench of sleeping favourites fills the space between the bars and the button; it hides in a narrow chat.
      const benchData = e.props.bodyColumns >= 90 ? await readBench($) : null
      const benchSlots = benchData ? Math.max(0, Math.min(BENCH_MAX, benchData.favs.length, Math.floor((e.props.bodyColumns * 8 - rings.width - 130) / BENCH_SLOT))) : 0
      const bench = benchData && benchSlots > 0 ? benchSvg(benchData.favs, benchData.busy, benchSlots) : null
      // Wraps when the chat is too narrow for both, so the button drops below the rings
      // instead of being clipped.
      const idle = (
        <Box paddingX={1} justifyContent="space-between" alignItems="center" flexWrap="wrap" marginBottom={1}>
          <Box flexShrink={0}>
            <Svg source={rings.source} alt={rings.alt} />
          </Box>
          {bench ? (
            <Box flexGrow={1} justifyContent="center" flexShrink={0}>
              <Svg source={bench.source} alt={bench.alt} width={bench.width} height={bench.height} />
            </Box>
          ) : null}
          <Box flexShrink={0}>
          <Button key="compact" label="Compact" onPress={async () => {
            // Runs as if "/compact <instructions>" was typed, once the session is idle. The
            // instructions are what a person would add by hand: keep what is needed to carry on.
            // $.session.compact() is not available in every host (desktop/SDK sessions reject it).
            try {
              await $.command.run({ command: 'compact', args: compactFocus })
            } catch (err) {
              $.ui.toast(`Compact failed: ${String((err as Error)?.message ?? err)}`)
            }
          }} />
          </Box>
        </Box>
      )
      return <Box flexDirection="column">{idle}{below}{dev}</Box>
    }

    const { Box, Text, Svg } = $.ui.resolve(e)
    await read($, tick)
    const stopped = await getStopped($)
    const now = stopped || (await $.clock.now())
    const done = list.filter(s => s.status === 'completed').length
    const pct = Math.round((done / list.length) * 100)
    const label = `Tasks ${done}/${list.length}`

    // One block per step, a thin gap between them. A running step fills toward 90%
    // as time passes, a finished one is green, a paused one amber.
    const W = 640
    const H = 22
    const SEP = 3
    const n = list.length
    const bw = (W - SEP * (n - 1)) / n
    const fit = (t: string) => {
      const max = Math.max(3, Math.floor(bw / 7.2) - 1)
      return t.length > max ? t.slice(0, max - 1) + '…' : t
    }
    const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    let blocks = ''
    list.forEach((st, i) => {
      const x = i * (bw + SEP)
      blocks += `<rect x="${x}" width="${bw}" height="${H}" fill="${TRACK}"/>`
      let text = fit(st.content)
      let color = '#9ca3af'
      if (st.status === 'completed') {
        blocks += `<rect x="${x}" width="${bw}" height="${H}" fill="#22c55e"/>`
        text = 'Completed'
        color = '#ffffff'
      } else if (st.status === 'in_progress') {
        const secs = Math.max(0, (now - (st.startedAt ?? now)) / 1000)
        const frac = 0.9 * (1 - Math.exp(-secs / 25))
        const fill = isPaused ? '#f59e0b' : `url(#g${i})`
        blocks +=
          `<defs><linearGradient id="g${i}" x1="0" x2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="0.55" stop-color="#a855f7"/><stop offset="1" stop-color="#f472b6"/></linearGradient></defs>` +
          `<rect x="${x}" width="${Math.max(4, bw * frac)}" height="${H}" fill="${fill}"/>`
        text = isPaused ? 'Paused' : 'In Progress'
        color = '#ffffff'
      }
      blocks += `<text x="${x + bw / 2}" y="${H / 2 + 4.2}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="600" fill="${color}">${esc(text)}</text>`
    })
    const source =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">` +
      `<defs><clipPath id="c"><rect width="${W}" height="${H}" rx="${H / 2}"/></clipPath></defs>` +
      `<g clip-path="url(#c)">${blocks}</g></svg>`

    const row = (
      <Box paddingX={1} alignItems="center" marginBottom={1}>
        <Box flexShrink={0}>
          <Text color={isPaused ? '#f59e0b' : '#a855f7'}>● </Text>
        </Box>
        <Box flexShrink={0}>
          <Text bold>{label}  </Text>
        </Box>
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          <Svg source={source} alt={`${label}, ${pct}%${isPaused ? ', paused' : ''}`} />
        </Box>
        <Text dimColor>  {pct}%  </Text>
        <Text color={ORANGE}>×{list.length}</Text>
      </Box>
    )
    // The agent crabs (agent-crabs mod) sit in what is beneath; the dev row closes the stack.
    return <Box flexDirection="column">{below}{row}{dev}</Box>
  })
}
