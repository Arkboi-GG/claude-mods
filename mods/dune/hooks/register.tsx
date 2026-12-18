import type { Register } from 'claude-code'

// Dark carbon-like ripples: matte black with a cool sheen along the crests.
// (Close-up sand ripples in the dark: many thin wavy crests catching a little light, drifting very slowly. The field is
// drawn tilted, in bands that each sway and brighten on their own slow beat, so the light seems to move over the sand.
// Wide soft patches of shade lie over it, like the light falling across a dune.)

// A small seeded random, so the ripples are the same every time.
function rng(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

const LINE_GAP = 34
const FIRST = -560
const LAST = 1500
const BANDS = 8
const SEG = 150
const FROM = -500
const TO = 2100

// One ripple crest: a long sinuous line, each hump a different size.
function crest(y: number, r: () => number): string {
  let d = `M${FROM + Math.round(r() * 60)} ${y}`
  let up = r() > 0.5
  for (let x = FROM; x < TO; x += SEG) {
    const bend = (6 + r() * 16) * (up ? -1 : 1)
    d += `q${SEG / 2} ${bend.toFixed(1)} ${SEG} ${(r() * 5 - 2.5).toFixed(1)}`
    up = !up
  }
  return d
}

function build(): string {
  const r = rng(7)
  let css = ''
  let field = ''
  const total = Math.ceil((LAST - FIRST) / LINE_GAP)
  const perBand = Math.ceil(total / BANDS)
  for (let b = 0; b < BANDS; b++) {
    let dark = ''
    let light = ''
    for (let i = 0; i < perBand; i++) {
      const y = FIRST + (b * perBand + i) * LINE_GAP + Math.round(r() * 8)
      const d = crest(y, r)
      dark += `<path d="${d}"/>`
      light += `<path d="${d}"/>`
    }
    const sway = 14 + Math.round(r() * 22)
    const slide = 18 + Math.round(r() * 30)
    const secs = 70 + Math.round(r() * 60)
    const beat = 40 + Math.round(r() * 40)
    css += `.b${b}{animation:m${b} ${secs}s ease-in-out infinite alternate,p${b} ${beat}s ease-in-out infinite alternate}` +
      `@keyframes m${b}{to{transform:translate(${b % 2 ? -sway : sway}px,${slide}px)}}` +
      `@keyframes p${b}{from{opacity:.7}to{opacity:1}}`
    field +=
      `<g class="b${b}">` +
      `<g fill="none" stroke="#000" stroke-opacity=".45" stroke-width="9" transform="translate(0 4)">${dark}</g>` +
      `<g fill="none" stroke="#8d97a3" stroke-opacity=".04" stroke-width="2.6">${light}</g>` +
      `</g>`
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">` +
    `<defs>` +
    `<linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0.55">` +
    `<stop offset="0" stop-color="#000" stop-opacity=".15"/><stop offset=".22" stop-color="#000" stop-opacity=".85"/>` +
    `<stop offset=".42" stop-color="#000" stop-opacity=".05"/><stop offset=".6" stop-color="#000" stop-opacity=".7"/>` +
    `<stop offset=".82" stop-color="#000" stop-opacity=".1"/><stop offset="1" stop-color="#000" stop-opacity=".8"/></linearGradient>` +
    `<radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".75"/></radialGradient>` +
    `</defs>` +
    `<style>${css}</style>` +
    `<rect width="1600" height="900" fill="#020203"/>` +
    `<g transform="rotate(-24 800 450)">${field}</g>` +
    `<rect width="1600" height="900" fill="url(#sweep)"/>` +
    `<rect width="1600" height="900" fill="url(#vig)"/>` +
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
    return <Svg source={SCENE} alt="Slow, very dark sand ripples" />
  })
}
