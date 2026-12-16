import { getStroke } from 'perfect-freehand'
import {
  FILL_OPACITY,
  FONT_STACK,
  HIGHLIGHT_OPACITY,
  HIGHLIGHT_SCALE,
  LINE_HEIGHT,
  PEN_SIZE,
  STICKY_FILL,
  STICKY_INK,
  STROKE_WIDTH,
  type Palette,
} from './constants'
import { fontById, fontFamily } from './fonts'
import { isEmbed, mediaOf } from './media'
import { type BoxTextLayout, CARD_INSET, boxTextLayout, isList, lineAroundLabel, lineLabelLayout, linkLayout, textLinks, textListLayout } from './layout'
import { firstBaseline } from './textMetrics'
import type { BoxEl, El, FreedrawEl, StickyEl, StrokePoint, TextEl, VoiceEl } from './types'

/**
 * A render primitive is a tiny, framework-free description of an SVG node.
 * The live canvas renders these with React and exports serialize them to
 * markup, so the board and its PDF/PNG/SVG exports can never drift apart.
 */
export type Attrs = Record<string, string | number>
export type Prim =
  | { tag: 'path' | 'rect' | 'ellipse' | 'circle' | 'image'; attrs: Attrs }
  | { tag: 'text'; attrs: Attrs; lines: { x: number; y: number; text: string }[] }

const pathCache = new WeakMap<FreedrawEl, string>()

const avg = (a: number, b: number) => (a + b) / 2

/**
 * A smooth closed path along the outline: from midpoint to midpoint, each piece
 * bending toward the outline point between them (a quadratic B-spline). Every
 * curve uses a real outline point as its control, so unevenly spaced points
 * never make kinks (the "T" shorthand guesses each bend by mirroring the last).
 */
function outlineToPath(points: number[][]) {
  const len = points.length
  if (len < 4) return ''
  const f = (n: number) => n.toFixed(2)
  const mid = (i: number) => {
    const a = points[i % len]
    const b = points[(i + 1) % len]
    return `${f(avg(a[0], b[0]))},${f(avg(a[1], b[1]))}`
  }
  let d = `M${mid(0)}`
  for (let i = 1; i <= len; i++) {
    const c = points[i % len]
    d += `Q${f(c[0])},${f(c[1])} ${mid(i)}`
  }
  return d + 'Z'
}

/**
 * Fast strokes arrive as sparse points; joining them with straight segments
 * looks jagged. Fill long gaps with a centripetal Catmull-Rom curve (which
 * passes through every real point without overshooting) before outlining.
 */
function smoothPoints(pts: StrokePoint[], step: number): StrokePoint[] {
  if (pts.length < 3) return pts
  const out: StrokePoint[] = [pts[0]]
  const last = pts.length - 1
  for (let i = 0; i < last; i++) {
    const p0 = pts[Math.max(i - 1, 0)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(i + 2, last)]
    const n = Math.min(48, Math.floor(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let k = 1; k < n; k++) out.push(catmullRom(p0, p1, p2, p3, k / n))
    out.push(p2)
  }
  return out
}

function catmullRom(p0: StrokePoint, p1: StrokePoint, p2: StrokePoint, p3: StrokePoint, t: number): StrokePoint {
  const knot = (a: StrokePoint, b: StrokePoint) => Math.max(Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])), 1e-4)
  const t1 = knot(p0, p1)
  const t2 = t1 + knot(p1, p2)
  const t3 = t2 + knot(p2, p3)
  const u = t1 + (t2 - t1) * t
  const lerp = (a: number[], b: number[], ta: number, tb: number) => {
    const w = (u - ta) / (tb - ta)
    return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w]
  }
  const a1 = lerp(p0, p1, 0, t1)
  const a2 = lerp(p1, p2, t1, t2)
  const a3 = lerp(p2, p3, t2, t3)
  const b1 = lerp(a1, a2, 0, t2)
  const b2 = lerp(a2, a3, t1, t3)
  const [x, y] = lerp(b1, b2, t1, t2)
  return [x, y, p1[2] + (p2[2] - p1[2]) * t]
}

/**
 * Clean up raw pen input before it becomes an outline. An Apple Pencil reports
 * ~240 samples a second with a fraction of a pixel of tremor, and its pressure
 * flickers from one sample to the next. Fed straight in, every wobble becomes
 * a bump in the outline, which shows as jagged edges once you zoom in. So:
 * samples that crowd together are thinned out, the path is gently smoothed
 * (ends stay put), and pressure is smoothed so the width swells gradually.
 * Only the drawing is affected; the saved points are untouched.
 */
function steadyPoints(pts: StrokePoint[], size: number): StrokePoint[] {
  if (pts.length < 3) return pts
  // 1. thin out samples closer together than a fraction of the stroke width
  const minGap = Math.max(0.3, size * 0.08)
  const kept: StrokePoint[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const last = kept[kept.length - 1]
    if (Math.hypot(pts[i][0] - last[0], pts[i][1] - last[1]) >= minGap) kept.push(pts[i])
  }
  kept.push(pts[pts.length - 1])
  if (kept.length < 3) return kept
  // distance along the stroke at each point
  const along = [0]
  for (let i = 1; i < kept.length; i++) along.push(along[i - 1] + Math.hypot(kept[i][0] - kept[i - 1][0], kept[i][1] - kept[i - 1][1]))
  const total = along[along.length - 1]
  // 2. smooth position and pressure along the stroke (a Gaussian over a stretch tied to the pen
  //    width: tremor goes, while any rounding of corners stays hidden inside the line itself).
  //    Near the ends the stretch shrinks, so the stroke starts and ends exactly where it did.
  const sigmaXY = Math.max(0.9, size * 0.33)
  const sigmaP = Math.max(3, size * 1.5)
  const out: StrokePoint[] = []
  let lo = 0
  for (let i = 0; i < kept.length; i++) {
    const room = Math.min(along[i], total - along[i])
    const sx = Math.min(sigmaXY, room / 2.5)
    const reach = Math.max(sx, sigmaP) * 2.5
    while (along[lo] < along[i] - reach) lo++
    let wx = 0, x = 0, y = 0, wp = 0, pr = 0
    for (let k = lo; k < kept.length && along[k] <= along[i] + reach; k++) {
      const d = along[k] - along[i]
      const gp = Math.exp(-(d * d) / (2 * sigmaP * sigmaP))
      wp += gp
      pr += kept[k][2] * gp
      if (sx > 0.01 && Math.abs(d) <= sx * 2.5) {
        const g = Math.exp(-(d * d) / (2 * sx * sx))
        wx += g
        x += kept[k][0] * g
        y += kept[k][1] * g
      }
    }
    out.push(wx > 0 ? [x / wx, y / wx, pr / wp] : [kept[i][0], kept[i][1], pr / wp])
  }
  return out
}

export function freedrawPath(el: FreedrawEl, complete = true) {
  const cached = pathCache.get(el)
  if (cached !== undefined) return cached
  const size = PEN_SIZE[el.size] * (el.highlight ? HIGHLIGHT_SCALE : 1)
  const outline = getStroke(smoothPoints(steadyPoints(el.points, size), Math.max(1.5, size * 0.3)), {
    size,
    // a highlighter keeps an even width
    thinning: el.highlight ? 0 : el.pressure ? 0.65 : 0.55,
    smoothing: 0.55,
    streamline: el.pressure ? 0.35 : 0.5,
    simulatePressure: !el.pressure,
    easing: (t) => t,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true },
    last: complete,
  })
  const d = outlineToPath(outline)
  pathCache.set(el, d)
  return d
}

/** Checkboxes, bullets and link underlines: drawn with the text, hidden with it while it's being written. */
export const LABEL_MARK = 'label-mark'

/** A quiet underline under each web address in a note, text or label (a click opens it). */
function underlines(el: BoxEl | StickyEl | TextEl, fill: string): Prim[] {
  return textLinks(el).map((l) => ({ tag: 'rect', attrs: { className: LABEL_MARK, x: l.x, y: l.y + l.fontSize * 0.12, width: l.w, height: Math.max(0.75, l.fontSize * 0.055), fill, fillOpacity: 0.55 } }))
}

function labelPrims(el: BoxEl | StickyEl, fill: string): Prim[] {
  if (!el.text) return []
  const l = boxTextLayout(el)
  if (!l.marks) return [{ tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: l.fontSize, fill }, lines: l.lines }, ...underlines(el, fill)]
  return [...listPrims(l, fill), ...underlines(el, fill)]
}

/** A list in a note, label or free text: checkboxes and bullets drawn in front, ticked items quieter. */
function listPrims(l: BoxTextLayout, fill: string): Prim[] {
  const out: Prim[] = []
  for (const m of l.marks ?? []) {
    const s = m.size
    if (m.kind === 'dot') out.push({ tag: 'circle', attrs: { className: LABEL_MARK, cx: m.x + s * 0.35, cy: m.y + s / 2, r: l.fontSize * 0.11, fill } })
    else if (m.kind === 'box') out.push({ tag: 'rect', attrs: { className: LABEL_MARK, x: m.x, y: m.y, width: s, height: s, rx: s * 0.24, ry: s * 0.24, fill: 'none', stroke: fill, strokeOpacity: 0.7, strokeWidth: Math.max(1, s * 0.1) } })
    else {
      out.push({ tag: 'rect', attrs: { className: LABEL_MARK, x: m.x, y: m.y, width: s, height: s, rx: s * 0.24, ry: s * 0.24, fill, fillOpacity: 0.75 } })
      out.push({ tag: 'path', attrs: { className: LABEL_MARK, d: `M${m.x + s * 0.25},${m.y + s * 0.53} L${m.x + s * 0.43},${m.y + s * 0.71} L${m.x + s * 0.76},${m.y + s * 0.32}`, fill: 'none', stroke: '#ffffff', strokeWidth: s * 0.14, strokeLinecap: 'round', strokeLinejoin: 'round' } })
    }
  }
  const open = l.lines.filter((x) => !x.done)
  const done = l.lines.filter((x) => x.done)
  if (open.length) out.push({ tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: l.fontSize, fill }, lines: open })
  if (done.length) out.push({ tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: l.fontSize, fill, fillOpacity: 0.45 }, lines: done })
  return out
}

/** Label colour on a shape: readable on solid fills, otherwise the shape's own colour. */
export function labelColor(el: BoxEl, palette: Palette) {
  if (el.fill !== 'solid') return palette[el.color]
  if (el.color === 'yellow') return STICKY_INK
  // ink is near-black in light mode and near-white in dark mode
  if (el.color === 'ink') return palette.ink === STICKY_INK ? '#ffffff' : STICKY_INK
  return '#ffffff'
}

/** Card surface for link cards and swatches; light in exports, dark in dark mode. */
function cardPrim(el: { x: number; y: number; w: number; h: number }, dark: boolean): Prim {
  return {
    tag: 'rect',
    attrs: {
      className: 'card-paper',
      x: el.x,
      y: el.y,
      width: el.w,
      height: el.h,
      rx: 10,
      ry: 10,
      fill: dark ? '#2a2a2d' : '#ffffff',
      stroke: dark ? '#ffffff' : '#000000',
      strokeOpacity: dark ? 0.1 : 0.08,
      strokeWidth: 1,
    },
  }
}

export function elementPrims(el: El, palette: Palette, assetUrl?: (hash: string) => string | undefined): Prim[] {
  const color = palette[el.color]
  // ink is near-white only in the dark palette
  const dark = palette.ink !== STICKY_INK
  switch (el.type) {
    // slide frames are drawn by the editor overlay only, never in exports or previews
    case 'slide':
      return []
    case 'link': {
      // videos and music: the service's player covers the card on the board; this is what shows while it loads, and in exports
      const media = mediaOf(el.url, el.player)
      if (isEmbed(media)) {
        const href = el.image ? assetUrl?.(el.image) : undefined
        const band = Math.min(52, el.h * 0.3)
        const out: Prim[] = [{ tag: 'rect', attrs: { x: el.x, y: el.y, width: el.w, height: el.h, rx: 12, ry: 12, fill: '#26262a' } }]
        if (href) out.push({ tag: 'image', attrs: { href, x: el.x, y: el.y, width: el.w, height: el.h, preserveAspectRatio: 'xMidYMid slice' } })
        out.push(
          { tag: 'rect', attrs: { x: el.x, y: el.y + el.h - band, width: el.w, height: band, fill: '#000000', fillOpacity: 0.55 } },
          { tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: 13, fill: '#ffffff' }, lines: [{ text: el.title.length > 44 ? `${el.title.slice(0, 43)}…` : el.title, x: el.x + 12, y: el.y + el.h - band + 20 }] },
          { tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: 11, fill: '#ffffff', fillOpacity: 0.75 }, lines: [{ text: media.service, x: el.x + 12, y: el.y + el.h - band + 37 }] },
        )
        return out
      }
      const l = linkLayout(el)
      const out: Prim[] = [cardPrim(el, dark)]
      if (l.image) {
        const href = el.image ? assetUrl?.(el.image) : undefined
        out.push(
          href
            ? { tag: 'image', attrs: { href, x: l.image.x, y: l.image.y, width: l.image.w, height: l.image.h, preserveAspectRatio: 'xMidYMid slice' } }
            : { tag: 'rect', attrs: { x: l.image.x, y: l.image.y, width: l.image.w, height: l.image.h, rx: 6, ry: 6, fill: '#8e8e93', fillOpacity: 0.14 } },
        )
      }
      // videos and music: a play button on the picture (it plays right there)
      if (l.play) {
        const { x, y, r } = l.play
        const t = r * 0.42
        out.push(
          { tag: 'circle', attrs: { cx: x, cy: y, r, fill: '#ffffff', fillOpacity: 0.94 } },
          { tag: 'path', attrs: { d: `M${x - t * 0.62},${y - t} L${x + t},${y} L${x - t * 0.62},${y + t} Z`, fill: '#1d1d1f', strokeLinejoin: 'round', stroke: '#1d1d1f', strokeWidth: r * 0.08 } },
        )
      }
      for (const line of l.lines) {
        out.push({
          tag: 'text',
          attrs: { fontFamily: FONT_STACK, fontSize: line.size, fill: line.muted ? palette.gray : palette.ink },
          lines: [{ text: line.text, x: line.x, y: line.y }],
        })
      }
      return out
    }
    case 'swatch': {
      const labelSize = 13
      const labelH = 30
      return [
        cardPrim(el, dark),
        {
          tag: 'rect',
          attrs: {
            x: el.x + CARD_INSET,
            y: el.y + CARD_INSET,
            width: Math.max(el.w - CARD_INSET * 2, 1),
            height: Math.max(el.h - CARD_INSET - labelH, 1),
            rx: 6,
            ry: 6,
            fill: el.hex,
          },
        },
        {
          tag: 'text',
          attrs: { fontFamily: FONT_STACK, fontSize: labelSize, fill: palette.ink },
          lines: [{ text: el.hex.toUpperCase(), x: el.x + 10, y: el.y + el.h - labelH / 2 + labelSize * 0.36 }],
        },
      ]
    }
    case 'font': {
      // a big "Aa", a sample line in the font, and its name
      const f = fontById(el.font)
      const family = `${fontFamily(el.font)}, ${FONT_STACK}`
      const pad = 16
      const aa = Math.min(el.h * 0.4, el.w * 0.32, 96)
      const sampleSize = Math.min(18, Math.max(12, el.w / 16))
      const room = Math.max(4, Math.floor((el.w - pad * 2) / (sampleSize * 0.52)))
      const raw = el.sample?.trim() || 'The quick brown fox jumps over the lazy dog'
      const sample = raw.length > room ? `${raw.slice(0, room - 1).trimEnd()}…` : raw
      const nameSize = 11.5
      return [
        cardPrim(el, dark),
        { tag: 'text', attrs: { fontFamily: family, fontSize: aa, fill: palette.ink }, lines: [{ text: 'Aa', x: el.x + pad - aa * 0.04, y: el.y + pad + aa * 0.82 }] },
        { tag: 'text', attrs: { fontFamily: family, fontSize: sampleSize, fill: palette.ink }, lines: [{ text: sample, x: el.x + pad, y: el.y + el.h - pad - nameSize * 1.6 - 6 }] },
        {
          tag: 'text',
          attrs: { fontFamily: FONT_STACK, fontSize: nameSize, fill: palette.gray },
          lines: [{ text: f ? `${f.name} · ${f.category}` : el.font, x: el.x + pad, y: el.y + el.h - pad + 1 }],
        },
      ]
    }
    case 'voice':
      return voicePrims(el, palette)
    case 'sticky':
      return [
        {
          tag: 'rect',
          attrs: {
            className: 'sticky-paper',
            x: el.x,
            y: el.y,
            width: el.w,
            height: el.h,
            rx: 4,
            ry: 4,
            fill: STICKY_FILL[el.color],
            stroke: '#000000',
            strokeOpacity: 0.06,
            strokeWidth: 1,
          },
        },
        ...labelPrims(el, STICKY_INK),
      ]
    case 'image': {
      const href = assetUrl?.(el.asset)
      if (!href) {
        return [
          {
            tag: 'rect',
            attrs: { x: el.x, y: el.y, width: el.w, height: el.h, rx: 4, ry: 4, fill: '#8e8e93', fillOpacity: 0.16 },
          },
        ]
      }
      return [
        {
          tag: 'image',
          attrs: { href, x: el.x, y: el.y, width: el.w, height: el.h, preserveAspectRatio: 'none' },
        },
      ]
    }
    case 'freedraw': {
      const d = freedrawPath(el)
      if (!d) {
        const [x, y] = el.points[0]
        const r = (PEN_SIZE[el.size] * (el.highlight ? HIGHLIGHT_SCALE : 1)) / 2
        return [{ tag: 'circle', attrs: el.highlight ? { cx: x, cy: y, r, fill: color, fillOpacity: HIGHLIGHT_OPACITY } : { cx: x, cy: y, r, fill: color } }]
      }
      return [{ tag: 'path', attrs: el.highlight ? { d, fill: color, fillOpacity: HIGHLIGHT_OPACITY } : { d, fill: color } }]
    }
    case 'rect':
    case 'ellipse': {
      const sw = STROKE_WIDTH[el.size]
      const fill = el.fill === 'none' ? 'none' : color
      const common: Attrs = {
        stroke: color,
        strokeWidth: sw,
        fill,
        strokeLinejoin: 'round',
      }
      if (el.fill !== 'none') common.fillOpacity = FILL_OPACITY[el.fill]
      const label = labelPrims(el, labelColor(el, palette))
      if (el.type === 'rect') {
        const r = Math.min(8, Math.abs(el.w) / 4, Math.abs(el.h) / 4)
        return [{ tag: 'rect', attrs: { x: el.x, y: el.y, width: el.w, height: el.h, rx: r, ry: r, ...common } }, ...label]
      }
      return [
        {
          tag: 'ellipse',
          attrs: { cx: el.x + el.w / 2, cy: el.y + el.h / 2, rx: el.w / 2, ry: el.h / 2, ...common },
        },
        ...label,
      ]
    }
    case 'line':
    case 'arrow': {
      const sw = STROKE_WIDTH[el.size]
      const common: Attrs = { stroke: color, strokeWidth: sw, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }
      // a label sits on the middle of the line, and the line makes room for it
      const label = lineLabelLayout(el)
      const at = (t: number) => `${el.x1 + (el.x2 - el.x1) * t},${el.y1 + (el.y2 - el.y1) * t}`
      let d = lineAroundLabel(el, label)
        .map(([a, b]) => `M${at(a)} L${at(b)}`)
        .join(' ')
      if (el.type === 'arrow') {
        const len = Math.hypot(el.x2 - el.x1, el.y2 - el.y1)
        if (len > 0.5) {
          const angle = Math.atan2(el.y2 - el.y1, el.x2 - el.x1)
          const head = Math.min(Math.max(12, sw * 4), len * 0.6)
          const spread = Math.PI / 7
          const ax = el.x2 - head * Math.cos(angle - spread)
          const ay = el.y2 - head * Math.sin(angle - spread)
          const bx = el.x2 - head * Math.cos(angle + spread)
          const by = el.y2 - head * Math.sin(angle + spread)
          d += ` M${ax},${ay} L${el.x2},${el.y2} L${bx},${by}`
        }
      }
      const path: Prim = { tag: 'path', attrs: { d: d.trim() || `M${el.x2},${el.y2}`, ...common } }
      if (!label) return [path]
      return [path, { tag: 'text', attrs: { fontFamily: FONT_STACK, fontSize: label.fontSize, fill: color }, lines: label.lines }]
    }
    case 'text': {
      if (isList(el.text)) return [...listPrims(textListLayout(el), color), ...underlines(el, color)]
      const lh = el.fontSize * LINE_HEIGHT
      const base = firstBaseline(el.fontSize)
      const lines = el.text.split('\n').map((text, i) => ({ x: el.x, y: el.y + base + i * lh, text }))
      return [
        {
          tag: 'text',
          attrs: { fontFamily: FONT_STACK, fontSize: el.fontSize, fill: color },
          lines,
        },
        ...underlines(el, color),
      ]
    }
  }
}

const kebab = (k: string) => (k === 'className' ? 'class' : k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase()))
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Markup for exports. Boards can come from anyone, so every value is escaped. */
export function primToMarkup(p: Prim): string {
  const attrs = Object.entries(p.attrs)
    .map(([k, v]) => `${kebab(k)}="${esc(String(v))}"`)
    .join(' ')
  if (p.tag === 'text') {
    const spans = p.lines
      .map((l) => `<tspan x="${esc(String(l.x))}" y="${esc(String(l.y))}">${esc(l.text) || ' '}</tspan>`)
      .join('')
    return `<text ${attrs} xml:space="preserve">${spans}</text>`
  }
  return `<${p.tag} ${attrs}/>`
}

/**
 * A voice note: a play button, its waveform and its length. While it plays
 * (`playing`, 0–1 through), the button shows pause, the waveform fills in and
 * the time counts down, in exactly the same shapes, so it zooms with the board.
 */
export function voicePrims(el: VoiceEl, palette: Palette, playing?: number): Prim[] {
  const dark = palette.ink !== STICKY_INK
  const r = Math.min(el.h * 0.34, 22)
  const cx = el.x + 12 + r
  const cy = el.y + el.h / 2
  const t = r * 0.42
  const card = cardPrim(el, dark)
  const out: Prim[] = [
    { ...card, attrs: { ...card.attrs, rx: el.h / 2, ry: el.h / 2 } },
    { tag: 'circle', attrs: { cx, cy, r, fill: palette.ink } },
  ]
  const fg = dark ? '#1d1d1f' : '#ffffff'
  if (playing === undefined) out.push({ tag: 'path', attrs: { d: `M${cx - t * 0.62},${cy - t} L${cx + t},${cy} L${cx - t * 0.62},${cy + t} Z`, fill: fg } })
  else {
    const bw = r * 0.2
    out.push(
      { tag: 'rect', attrs: { x: cx - bw * 1.6, y: cy - t, width: bw, height: t * 2, rx: bw / 3, ry: bw / 3, fill: fg } },
      { tag: 'rect', attrs: { x: cx + bw * 0.6, y: cy - t, width: bw, height: t * 2, rx: bw / 3, ry: bw / 3, fill: fg } },
    )
  }
  const left = cx + r + 12
  const right = el.x + el.w - 52
  const peaks = el.peaks?.length ? el.peaks : [0.3]
  const n = Math.max(4, Math.floor((right - left) / 5))
  const done = playing === undefined ? -1 : Math.round(playing * n)
  for (let i = 0; i < n; i++) {
    const v = peaks[Math.floor((i / n) * peaks.length)] ?? 0.3
    const bh = Math.max(3, Math.min(1, Math.max(0, v)) * el.h * 0.5)
    const played = i < done
    out.push({ tag: 'rect', attrs: { x: left + i * 5, y: cy - bh / 2, width: 3, height: bh, rx: 1.5, ry: 1.5, fill: played ? palette.ink : palette.gray, fillOpacity: played ? 0.9 : 0.7 } })
  }
  const sec = playing === undefined ? Math.max(0, Math.round(el.duration)) : Math.ceil(Math.max(0, el.duration * (1 - playing)))
  out.push({
    tag: 'text',
    attrs: { fontFamily: FONT_STACK, fontSize: 13, fill: playing === undefined ? palette.gray : palette.ink },
    lines: [{ text: `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`, x: el.x + el.w - 44, y: cy + 4.5 }],
  })
  return out
}
