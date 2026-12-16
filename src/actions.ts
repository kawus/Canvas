import { flushSync } from 'react-dom'
import { regroup, unitBounds, units } from './groups'
import { FONT_SIZE, LINE_HEIGHT, STICKY_SIZE } from './constants'
import { center, geometricBounds, translateEl } from './geometry'
import { toWorld } from './handles'
import { newElementId, spotUrl } from './storage'
import { selectedElements, useStore } from './store'
import type { BoxEl, El, LineEl, StickyEl, TextEl } from './types'
import { cleanElements } from './sanitize'
import { clearArea, GAP, settleBox, showBox } from './placement'
import { fontById } from './fonts'

const S = () => useStore.getState()

/* ---------- Text editing ---------- */

interface EditSession {
  id: string
  before: El[]
}

let session: EditSession | null = null
let editorEl: HTMLTextAreaElement | null = null

export function registerEditor(el: HTMLTextAreaElement | null) {
  editorEl = el
}

/** Begin editing a text element. Must run inside the user gesture so iPadOS shows the keyboard. */
export function startEditing(id: string, before?: El[]) {
  const s = S()
  session = { id, before: before ?? s.doc.elements }
  flushSync(() => {
    s.select([])
    s.setEditing(id)
  })
  if (editorEl) {
    editorEl.focus({ preventScroll: true })
    const len = editorEl.value.length
    editorEl.setSelectionRange(len, len)
  }
}

/** Add text where the cursor is and start typing in it (or, given the words, just put them there). */
export function createTextAt(x: number, y: number, text = '') {
  const s = S()
  const fontSize = FONT_SIZE[s.style.fontSize]
  const el: TextEl = {
    id: newElementId(),
    type: 'text',
    color: s.style.color,
    x,
    y: y - (fontSize * LINE_HEIGHT) / 2,
    text,
    fontSize,
  }
  const before = s.doc.elements
  if (text) {
    s.commit([...before, el], before)
    s.select([el.id])
    return
  }
  s.setElementsLive([...before, el])
  startEditing(el.id, before)
}

/**
 * Add a sticky note and start typing in it (or, given the words, just put them on it).
 * It goes where it was asked for, or beside whatever is already there, and never
 * under the buttons at the edges of the screen (placement.ts).
 */
/** The notes made by typing in a row: where the next one goes. */
let typed: { last: string; rowStart: string } | null = null

/**
 * A note made by just typing (sticky tool picked). The first goes in the middle of
 * the view; each next one to the right of the one before, and when the row reaches
 * the edge of the screen, a new row starts underneath, so notes read in the order
 * they were written.
 */
export function createTypedSticky() {
  const s = S()
  const v = s.viewport
  let x = (window.innerWidth / 2 - v.x) / v.zoom
  let y = (window.innerHeight / 2.2 - v.y) / v.zoom
  let newRow = true
  let goOn = false
  const last = typed && s.doc.elements.find((e) => e.id === typed!.last)
  const first = typed && s.doc.elements.find((e) => e.id === typed!.rowStart)
  if (last?.type === 'sticky' && first?.type === 'sticky') {
    const area = clearArea()
    const lb = { minX: last.x, minY: last.y, maxX: last.x + last.w, maxY: last.y + last.h }
    const seen = lb.maxX > area.minX && lb.minX < area.maxX && lb.maxY > area.minY && lb.minY < area.maxY
    if (seen) {
      goOn = true
      const half = STICKY_SIZE / 2
      if (last.x + last.w + GAP + STICKY_SIZE <= area.maxX) {
        x = last.x + last.w + GAP + half
        y = last.y + half
        newRow = false
      } else {
        x = first.x + half
        y = Math.max(first.y + first.h, last.y + last.h) + GAP + half
      }
    }
  }
  // the next one in the run goes where it belongs, and the view follows it there
  const id = createStickyAt(x, y, '', goOn)
  typed = { last: id, rowStart: newRow ? id : typed!.rowStart }
}

export function createStickyAt(x: number, y: number, text = '', follow = false) {
  const s = S()
  const half = STICKY_SIZE / 2
  const want = { minX: x - half, minY: y - half, maxX: x + half, maxY: y + half }
  const spot = follow ? settleBox(want) : settleBox(want, { onScreen: true })
  if (follow) showBox(spot)
  const el: StickyEl = {
    id: newElementId(),
    type: 'sticky',
    color: s.style.stickyColor,
    x: spot.minX,
    y: spot.minY,
    w: STICKY_SIZE,
    h: STICKY_SIZE,
    text,
    fontSize: FONT_SIZE[s.style.fontSize],
  }
  const before = s.doc.elements
  if (text) {
    s.commit([...before, el], before)
    s.select([el.id])
    return el.id
  }
  s.setElementsLive([...before, el])
  startEditing(el.id, before)
  return el.id
}

/** Elements whose text is edited in place: free text, stickies and shape labels. */
export function isEditable(el: El | null | undefined): el is TextEl | StickyEl | BoxEl | LineEl {
  return !!el && (el.type === 'text' || el.type === 'sticky' || el.type === 'rect' || el.type === 'ellipse' || el.type === 'line' || el.type === 'arrow')
}

export function finishEditing() {
  const s = S()
  const id = s.editingId
  if (!id) return
  const before = session?.before ?? s.doc.elements
  session = null
  const el = s.doc.elements.find((e) => e.id === id)
  const prev = before.find((e) => e.id === id)
  if (!isEditable(el)) {
    s.setEditing(null)
    return
  }
  const text = (el.text ?? '').replace(/\s+$/, '')

  // a note or shape started with Tab and left empty goes again, with its line
  if (el.type !== 'text' && !text.trim() && tabbed.has(id)) {
    tabbed.delete(id)
    const without = s.doc.elements.filter((e) => e.id !== id && !((e.type === 'line' || e.type === 'arrow') && (e.start === id || e.end === id)))
    s.setElementsLive(without)
    s.setEditing(null)
    s.setTool('select')
    return
  }
  tabbed.delete(id)

  // Free text disappears when emptied; stickies and shapes stay.
  if (el.type === 'text' && !text.trim()) {
    const without = s.doc.elements.filter((e) => e.id !== id)
    if (prev) s.commit(without, before)
    else s.setElementsLive(without)
    s.setEditing(null)
    if (s.tool === 'text') s.setTool('select')
    return
  }

  const updated = { ...el, text } as El
  if (el.type !== 'text' && !text) delete (updated as BoxEl).text
  const elements = s.doc.elements.map((e) => (e.id === id ? updated : e))
  const prevText = prev && isEditable(prev) ? (prev.text ?? '') : null
  if (prevText === null || prevText !== text) s.commit(elements, before)
  else s.setElementsLive(elements)
  s.setEditing(null)
  s.setTool('select')
  s.select([id])
}

/** Notes and shapes started with Tab that haven't been written in yet. */
const tabbed = new Set<string>()

/** Whether Tab grows the board from this element: sticky notes (a mind map) and shapes (a flowchart). */
export const canTab = (el: El | null | undefined): el is StickyEl | BoxEl =>
  !!el && (el.type === 'sticky' || el.type === 'rect' || el.type === 'ellipse')

/**
 * Tab while writing a sticky note or a shape's label (or with one selected): it's done, and the next
 * one starts right beside it (or wherever there's room nearby). Notes are joined by a soft line, like a
 * mind map; shapes by an arrow in their own colour, like a flowchart. Tab again to keep going, so it
 * grows just by typing. Leave the new one empty and it goes again.
 */
export function nextNote(fromId?: string) {
  const s = S()
  // from the note or shape being written, or from a selected one
  const cur = s.doc.elements.find((e) => e.id === (fromId ?? s.editingId))
  if (!canTab(cur)) return
  if (s.editingId) finishEditing()
  const gap = cur.type === 'sticky' ? 72 : 96
  const want = { minX: cur.x + cur.w + gap, minY: cur.y, maxX: cur.x + cur.w * 2 + gap, maxY: cur.y + cur.h }
  // beside it even past the edge of the screen (the view follows), so the map keeps its shape
  const spot = settleBox(want)
  showBox(spot)
  const next: StickyEl | BoxEl =
    cur.type === 'sticky'
      ? { id: newElementId(), type: 'sticky', color: cur.color, x: spot.minX, y: spot.minY, w: cur.w, h: cur.h, text: '', fontSize: cur.fontSize }
      : { id: newElementId(), type: cur.type, color: cur.color, x: spot.minX, y: spot.minY, w: cur.w, h: cur.h, size: cur.size, fill: cur.fill, ...(cur.fontSize ? { fontSize: cur.fontSize } : {}) }
  // the line's ends follow the two (bindings.ts works them out)
  const line: LineEl =
    cur.type === 'sticky'
      ? { id: newElementId(), type: 'line', color: 'gray', size: 's', x1: cur.x + cur.w, y1: cur.y + cur.h / 2, x2: next.x, y2: next.y + next.h / 2, start: cur.id, end: next.id }
      : { id: newElementId(), type: 'arrow', color: cur.color, size: cur.size, x1: cur.x + cur.w, y1: cur.y + cur.h / 2, x2: next.x, y2: next.y + next.h / 2, start: cur.id, end: next.id }
  const base = S().doc.elements
  tabbed.add(next.id)
  S().setElementsLive([...base, line, next])
  startEditing(next.id, base)
}

/** "Just start typing": put the first key pressed into the note or text being edited. */
export function typeIntoEditor(chars: string) {
  const s = S()
  const el = s.doc.elements.find((e) => e.id === s.editingId)
  if (!isEditable(el)) return
  flushSync(() => updateEditingText((el.text ?? '') + chars))
  if (editorEl) {
    const len = editorEl.value.length
    editorEl.setSelectionRange(len, len)
  }
}

export function updateEditingText(text: string) {
  const s = S()
  const id = s.editingId
  if (!id) return
  s.setElementsLive(s.doc.elements.map((e) => (e.id === id && isEditable(e) ? ({ ...e, text } as El) : e)))
}

/* ---------- Selection actions ---------- */

export function cloneWithNewIds(els: El[], dx: number, dy: number): El[] {
  const ids = new Map(els.map((e) => [e.id, newElementId()]))
  return regroup(els).map((e) => {
    const c = { ...translateEl(e, dx, dy), id: ids.get(e.id)! }
    if (c.type === 'arrow' || c.type === 'line') {
      // keep connections inside the copied group, drop ones that point outside it
      if (c.start) c.start = ids.get(c.start)
      if (c.end) c.end = ids.get(c.end)
      if (!c.start) delete c.start
      if (!c.end) delete c.end
    }
    return c
  })
}

export function duplicateSelection() {
  const s = S()
  const sel = selectedElements(s)
  if (!sel.length) return
  // the copy goes beside the original (to its right if there's room), not on top of it
  const b = geometricBounds(sel)
  let dx = 16
  let dy = 16
  if (b) {
    const spot = settleBox(b, { ignore: new Set(sel.map((e) => e.id)), extra: [b] })
    if (spot !== b) {
      dx = spot.minX - b.minX
      dy = spot.minY - b.minY
      showBox(spot)
    }
  }
  const clones = cloneWithNewIds(sel, dx, dy)
  s.commit([...s.doc.elements, ...clones])
  s.select(clones.map((c) => c.id))
}

export function selectAll() {
  const s = S()
  if (s.tool !== 'select') s.setTool('select')
  s.select(s.doc.elements.map((e) => e.id))
}

export function nudge(dx: number, dy: number) {
  const s = S()
  if (!s.selectedIds.length) return
  const ids = new Set(s.selectedIds)
  s.commit(s.doc.elements.map((e) => (ids.has(e.id) ? translateEl(e, dx, dy) : e)))
}

export function bringToFront() {
  const s = S()
  const ids = new Set(s.selectedIds)
  if (!ids.size) return
  const els = s.doc.elements
  s.commit([...els.filter((e) => !ids.has(e.id)), ...els.filter((e) => ids.has(e.id))])
}

export function sendToBack() {
  const s = S()
  const ids = new Set(s.selectedIds)
  if (!ids.size) return
  const els = s.doc.elements
  s.commit([...els.filter((e) => ids.has(e.id)), ...els.filter((e) => !ids.has(e.id))])
}

/* ---------- Align & distribute ---------- */

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom'

/** Selected items that can be aligned. Connected arrows follow their shapes instead. */
export function alignable(els: El[]) {
  return els.filter((e) => !((e.type === 'arrow' || e.type === 'line') && (e.start || e.end)))
}

export function alignSelection(mode: AlignMode) {
  const s = S()
  // a group moves as one piece
  const items = units(alignable(selectedElements(s)))
  if (items.length < 2) return
  const all = geometricBounds(items.flat())!
  const moves = new Map<string, [number, number]>()
  for (const unit of items) {
    const b = unitBounds(unit)
    let dx = 0
    let dy = 0
    if (mode === 'left') dx = all.minX - b.minX
    if (mode === 'right') dx = all.maxX - b.maxX
    if (mode === 'hcenter') dx = (all.minX + all.maxX) / 2 - (b.minX + b.maxX) / 2
    if (mode === 'top') dy = all.minY - b.minY
    if (mode === 'bottom') dy = all.maxY - b.maxY
    if (mode === 'vcenter') dy = (all.minY + all.maxY) / 2 - (b.minY + b.maxY) / 2
    if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) for (const el of unit) moves.set(el.id, [dx, dy])
  }
  if (!moves.size) return
  s.commit(s.doc.elements.map((e) => (moves.has(e.id) ? translateEl(e, ...moves.get(e.id)!) : e)))
}

/** Even gaps between items, keeping the first and last in place. */
export function distributeSelection(axis: 'x' | 'y') {
  const s = S()
  const items = units(alignable(selectedElements(s)))
  if (items.length < 3) return
  const boxes = items.map((unit) => ({ unit, b: unitBounds(unit) }))
  const lo = (b: (typeof boxes)[0]['b']) => (axis === 'x' ? b.minX : b.minY)
  const hi = (b: (typeof boxes)[0]['b']) => (axis === 'x' ? b.maxX : b.maxY)
  boxes.sort((a, b) => lo(a.b) + hi(a.b) - (lo(b.b) + hi(b.b)))
  const start = lo(boxes[0].b)
  const end = Math.max(...boxes.map((x) => hi(x.b)))
  const sizes = boxes.reduce((sum, x) => sum + hi(x.b) - lo(x.b), 0)
  const gap = (end - start - sizes) / (boxes.length - 1)
  const moves = new Map<string, number>()
  let cursor = start
  for (const { unit, b } of boxes) {
    const d = cursor - lo(b)
    if (Math.abs(d) > 0.001) for (const el of unit) moves.set(el.id, d)
    cursor += hi(b) - lo(b) + gap
  }
  if (!moves.size) return
  s.commit(
    s.doc.elements.map((e) => {
      const d = moves.get(e.id)
      if (d === undefined) return e
      return axis === 'x' ? translateEl(e, d, 0) : translateEl(e, 0, d)
    }),
  )
}

/* ---------- Clipboard ---------- */

const CLIP_MARK = 'canvas-board/elements'
let pasteCount = 0

/** Canvas's own copy on the clipboard (other apps ignore it; pasting back into Canvas uses it). */
export const CLIP_TYPE = 'application/x-canvas-elements'

/** What copied things say, in reading order (top to bottom, left to right), for pasting into other apps. */
export function readableText(els: El[]): string[] {
  const words = (e: El): string => {
    switch (e.type) {
      case 'sticky':
      case 'text':
      case 'rect':
      case 'ellipse':
        return (e.text ?? '').trim()
      case 'link':
        return e.title && e.title !== e.url ? `${e.title.trim()} (${e.url})` : e.url
      case 'swatch':
        return e.hex.toUpperCase()
      case 'font': {
        const name = fontById(e.font)?.name ?? e.font
        return e.sample ? `${name}: ${e.sample}` : name
      }
      default:
        return ''
    }
  }
  const items = els.map((e) => ({ e, b: geometricBounds([e])! })).filter((x) => x.b && words(x.e))
  // rows: things whose tops are close sit on the same line, read left to right
  items.sort((a, b) => a.b.minY - b.b.minY)
  const rows: (typeof items)[] = []
  for (const it of items) {
    const row = rows[rows.length - 1]
    const h = it.b.maxY - it.b.minY
    if (row && it.b.minY < Math.min(...row.map((r) => r.b.maxY)) - h * 0.4) row.push(it)
    else rows.push([it])
  }
  return rows.flatMap((r) => r.sort((a, b) => a.b.minX - b.b.minX)).map((x) => words(x.e))
}

const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Copy: other apps get readable text (one item per line, in reading order), and
 * Canvas gets its own copy back (as a type of its own, and inside the HTML version
 * for browsers that drop types they don't know).
 */
export function copySelection(e?: ClipboardEvent) {
  const s = S()
  const sel = selectedElements(s)
  if (!sel.length) return false
  const payload = JSON.stringify({ type: CLIP_MARK, elements: sel })
  const lines = readableText(sel)
  const text = lines.join('\n')
  const html = `<meta charset="utf-8"><div data-canvas-elements="${encodeURIComponent(payload)}">${lines.map((l) => `<p>${escapeHtml(l).replace(/\n/g, '<br>')}</p>`).join('')}</div>`
  pasteCount = 0
  if (e?.clipboardData) {
    e.clipboardData.setData(CLIP_TYPE, payload)
    e.clipboardData.setData('text/html', html)
    e.clipboardData.setData('text/plain', text)
    e.preventDefault()
  } else if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    navigator.clipboard
      .write([new ClipboardItem({ 'text/plain': new Blob([text], { type: 'text/plain' }), 'text/html': new Blob([html], { type: 'text/html' }) })])
      .catch(() => {})
  } else {
    navigator.clipboard?.writeText(text).catch(() => {})
  }
  return true
}

/** Canvas's own copy from a paste, if it carries one (from this or another board). */
export function canvasCopyIn(data: DataTransfer | null): string | null {
  if (!data) return null
  const own = data.getData(CLIP_TYPE)
  if (own) return own
  const m = /data-canvas-elements="([^"]+)"/.exec(data.getData('text/html'))
  if (!m) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}

export function pasteText(text: string) {
  const s = S()
  let els: El[] | null = null
  try {
    const parsed = JSON.parse(text)
    // a copy can come from anywhere (another site can put text on the clipboard): checked like any board
    if (parsed?.type === CLIP_MARK && Array.isArray(parsed.elements)) els = cleanElements(parsed.elements)
  } catch {
    /* plain text */
  }
  if (els && els.length) {
    pasteCount++
    const b = geometricBounds(els)!
    const v = s.viewport
    // Paste in place, offset a little each time; if that's off-screen, paste at the viewport center.
    let dx = pasteCount * 16
    let dy = pasteCount * 16
    const [vx0, vy0] = toWorld(v, 0, 0)
    const [vx1, vy1] = toWorld(v, window.innerWidth, window.innerHeight)
    const visible = b.maxX + dx > vx0 && b.minX + dx < vx1 && b.maxY + dy > vy0 && b.minY + dy < vy1
    if (!visible) {
      const [cx, cy] = center(b)
      dx = (vx0 + vx1) / 2 - cx
      dy = (vy0 + vy1) / 2 - cy
    }
    const clones = cloneWithNewIds(els, dx, dy)
    s.setTool('select')
    s.commit([...s.doc.elements, ...clones])
    s.select(clones.map((c) => c.id))
    return
  }
  const clean = text.replace(/\r\n/g, '\n').trim()
  if (!clean) return
  const v = s.viewport
  const [cx, cy] = toWorld(v, window.innerWidth / 2, window.innerHeight / 2)
  const el: TextEl = {
    id: newElementId(),
    type: 'text',
    color: s.style.color,
    x: cx,
    y: cy,
    text: clean.slice(0, 5000),
    fontSize: FONT_SIZE[s.style.fontSize],
  }
  s.setTool('select')
  s.commit([...s.doc.elements, el])
  s.select([el.id])
  // a list (from Notes, an email…): it lands as text, and can become one note per line
  const lines = listLines(clean)
  if (lines.items.length >= 2 && lines.items.length <= 60) s.showToast('Pasted as text', { label: 'Make sticky notes', run: () => listToNotes(el.id) })
}

const BULLET = /^\s*(?:[-*•–·]|\d{1,3}[.)]|\[[ xX]?\])\s+/

/** The lines of a pasted list: a heading (a first line without a bullet, when the rest have one) and the items. */
function listLines(text: string) {
  const all = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const bulleted = (l: string) => BULLET.test(l)
  const heading = all.length > 2 && !bulleted(all[0]) && all.slice(1).every(bulleted) ? all[0] : null
  const items = (heading ? all.slice(1) : all).map((l) => l.replace(BULLET, '').trim()).filter(Boolean)
  return { heading, items }
}

/** Turn a pasted list into sticky notes, one per line, in a tidy grid where the text was (a heading stays as text above). */
function listToNotes(textId: string) {
  const s = S()
  const t = s.doc.elements.find((e) => e.id === textId)
  if (!t || t.type !== 'text') return
  const { heading, items } = listLines(t.text)
  if (items.length < 2) return
  const gap = 24
  const cols = Math.min(5, Math.ceil(Math.sqrt(items.length * 2)))
  const rows = Math.ceil(items.length / cols)
  const top = heading ? t.y + t.fontSize * LINE_HEIGHT + gap : t.y
  const want = { minX: t.x, minY: top, maxX: t.x + cols * STICKY_SIZE + (cols - 1) * gap, maxY: top + rows * STICKY_SIZE + (rows - 1) * gap }
  const spot = settleBox(want, { ignore: new Set([textId]), onScreen: true })
  const notes: StickyEl[] = items.map((text, i) => ({
    id: newElementId(),
    type: 'sticky',
    color: s.style.stickyColor,
    x: spot.minX + (i % cols) * (STICKY_SIZE + gap),
    y: spot.minY + Math.floor(i / cols) * (STICKY_SIZE + gap),
    w: STICKY_SIZE,
    h: STICKY_SIZE,
    text: text.slice(0, 500),
    fontSize: t.fontSize,
  }))
  const kept: El[] = heading ? [{ ...t, text: heading, x: spot.minX, y: spot.minY - t.fontSize * LINE_HEIGHT - gap }] : []
  const elements = [...s.doc.elements.filter((e) => e.id !== textId), ...kept, ...notes]
  s.commit(elements)
  s.select(notes.map((n) => n.id))
}

/** Copy a link that opens the board right at the selected thing (for "have a look at this one"). */
export function copySpotLink() {
  const s = S()
  if (s.selectedIds.length !== 1) return
  if (s.cloud === false) {
    s.showToast('Links to a spot need the board saved online')
    return
  }
  navigator.clipboard
    ?.writeText(spotUrl(s.doc.id, s.selectedIds[0]))
    .then(() => s.showToast('Link copied. It opens the board right here'))
    .catch(() => s.showToast('Couldn’t copy the link'))
}
