import type { Register } from 'claude-code'

// Very dark sand dunes, drifting slowly. Each layer is one wave drawn wider than the window and slid sideways by a whole
// number of its own periods, so the loop has no seam. Back layers are paler and slower, front layers darker and faster.
type Layer = { y: number; amp: number; period: number; color: string; edge: string; seconds: number; reverse?: boolean }

const LAYERS: Layer[] = [
  { y: 430, amp: 34, period: 800, color: '#16100a', edge: '#2b2014', seconds: 160 },
  { y: 540, amp: 44, period: 1000, color: '#1b140c', edge: '#33261a', seconds: 130, reverse: true },
  { y: 650, amp: 52, period: 640, color: '#221810', edge: '#3b2c1d', seconds: 105 },
  { y: 760, amp: 60, period: 880, color: '#2a1e13', edge: '#46341f', seconds: 85, reverse: true },
]

// One closed wave: a hump, then mirrored humps (q then t), at least two window widths wide, down to the bottom edge.
function wave(l: Layer): string {
  const half = l.period / 2
  const segments = Math.ceil(3400 / half)
  let d = `M0 ${l.y} q${half / 2} ${-l.amp * 2} ${half} 0`
  for (let i = 1; i < segments; i++) d += ` t${half} 0`
  return `${d} V900 H0Z`
}

function build(): string {
  let css = ''
  let body = ''
  LAYERS.forEach((l, i) => {
    const shift = l.period * Math.ceil(1600 / l.period)
    css += `.w${i}{animation:s${i} ${l.seconds}s linear infinite${l.reverse ? ' reverse' : ''}}@keyframes s${i}{to{transform:translateX(-${shift}px)}}`
    body += `<path class="w${i}" d="${wave(l)}" fill="${l.color}" stroke="${l.edge}" stroke-width="1.4"/>`
  })
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">` +
    `<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070503"/><stop offset="1" stop-color="#15100a"/></linearGradient>` +
    `<radialGradient id="glow" cx="75%" cy="14%" r="60%"><stop offset="0" stop-color="#4a3520" stop-opacity=".28"/><stop offset="1" stop-color="#4a3520" stop-opacity="0"/></radialGradient></defs>` +
    `<style>${css}</style>` +
    `<rect width="1600" height="900" fill="url(#sky)"/><rect width="1600" height="900" fill="url(#glow)"/>` +
    body +
    `</svg>`
  )
}

const SCENE = build()

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.theme.set({
      backdrop: { scene: 'dune', glass: { blur: 6, tint: '#0a0705', opacity: 0.3 } },
      overrideColorScheme: 'dark',
    })
    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.surface !== 'desktop' && e.surface !== 'mobile') return next(e)
    const { Svg } = $.ui.resolve(e)
    return <Svg source={SCENE} alt="Slow, very dark sand waves" />
  })
}
