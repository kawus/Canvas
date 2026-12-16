import { play } from './sound'
import { recognize, STILL_PX, STRAIGHTEN_MS, straightened } from './straighten'
import { useFeedback } from './feedback'
import { startCrop } from './crop'
import { groupOf, withGroups } from './groups'
import { cloneWithNewIds, createStickyAt, createTextAt, finishEditing, isEditable, startEditing } from './actions'
import { bindTarget, resolveDraftLine } from './bindings'
import { MAX_ZOOM, MIN_ZOOM } from './constants'
import { geometricBounds, hitTest, hitTopmost, hollowAt, normalizeBox, pointInBox, scaleEl, translateEl } from './geometry'
import { HANDLE_DIR, getHandles, hitHandle, selectionFrame, toWorld, type HandleId } from './handles'
import { gridStep, guidesFor, snapMove, snapTargets, snapValues, type SnapOptions } from './snap'
import { choosePencil, HOLD_MS, HOLD_SLOP, menuCenter, pickAt } from './pencilMenu'
import { startVoice } from './voice'
import { slideTagAt } from './slides'
import { newElementId } from './storage'
import { selectedElements, useStore } from './store'
import type { Box, El, FreedrawEl, LineEl, Point, StrokePoint, Tool, Viewport } from './types'
import { checkboxAt, linkAt, toggledText } from './layout'

type Action =
  | { kind: 'pan'; pointerId: number; sx: number; sy: number; vp: Viewport; touch: boolean; moved: boolean }
  /** `tap`: a Pencil stroke started with Select picked; a tap (no real movement) selects instead */
  | { kind: 'draw'; pointerId: number; el: FreedrawEl; tap?: { sx: number; sy: number; far: boolean }; still?: { sx: number; sy: number }; straight?: El }
  | {
      kind: 'shape'
      pointerId: number
      type: 'rect' | 'ellipse' | 'line' | 'arrow'
      start: Point
      sx: number
      sy: number
      /** element the arrow started on */
      bind?: string
      targets?: Box[]
    }
  | { kind: 'marquee'; pointerId: number; start: Point; base: string[]; sx: number; sy: number; moved: boolean }
  | {
      kind: 'move'
      pointerId: number
      sx: number
      sy: number
      start: Point
      before: El[]
      /**
       * The moving elements as they were when the drag started. Only these are
       * rewritten while dragging, so edits others make meanwhile are kept.
       */
      orig: Map<string, El>
      /** alt-drag: the moving elements are fresh copies */
      clones: boolean
      ids: Set<string>
      moved: boolean
      clickedId: string | null
      wasSelected: boolean
      alt: boolean
      /** snapping: boxes of other objects and the moving group's starting box */
      targets?: Box[]
      box?: Box
    }
  | {
      kind: 'resize'
      pointerId: number
      handle: HandleId
      sx: number
      sy: number
      box: Box
      before: El[]
      orig: Map<string, El>
      ids: Set<string>
      lockAspect: boolean
      targets?: Box[]
    }
  | { kind: 'endpoint'; pointerId: number; which: 1 | 2; id: string; before: El[]; sx: number; sy: number; orig: LineEl }
  | { kind: 'erase'; pointerId: number; last: Point; hits: Set<string> }
  /** the Pencil menu is open and the Pencil is still down: lift it on a choice to pick it */
  | { kind: 'pencilMenu'; pointerId: number }

interface PointerInfo {
  x: number
  y: number
  type: string
}

const S = () => useStore.getState()
const DRAG_THRESHOLD = 3
const DRAWING_TOOLS: Tool[] = ['pen', 'highlighter', 'eraser', 'sticky', 'rect', 'ellipse', 'arrow', 'line', 'text']

export function toolCursor(tool: Tool) {
  switch (tool) {
    case 'hand':
      return 'grab'
    case 'select':
      return 'default'
    case 'text':
      return 'text'
    case 'eraser':
      return `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Ccircle cx='10' cy='10' r='7' fill='white' fill-opacity='.6' stroke='%23666' stroke-width='1.5'/%3E%3C/svg%3E") 10 10, crosshair`
    default:
      return 'crosshair'
  }
}

export class CanvasController {
  private el: HTMLElement
  private pointers = new Map<number, PointerInfo>()
  private action: Action | null = null
  private pinch: { ids: [number, number]; dist: number; cx: number; cy: number; vp: Viewport } | null = null
  private lastDown: { t: number; x: number; y: number } | null = null
  private space = false
  /** the Pencil held still at the start of a stroke: the Pencil menu opens if it stays put */
  private hold: { pointerId: number; sx: number; sy: number; timer: number } | null = null
  private gestureZoom = 1
  private cleanup: (() => void)[] = []

  constructor(el: HTMLElement) {
    this.el = el
    const on = <K extends keyof WindowEventMap>(
      target: Window | HTMLElement,
      type: K,
      fn: (e: WindowEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, fn as EventListener, opts)
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts))
    }
    on(el, 'pointerdown', (e) => this.onDown(e))
    on(window, 'pointermove', (e) => this.onMove(e))
    on(window, 'pointerup', (e) => this.onUp(e))
    on(window, 'pointercancel', (e) => this.onUp(e, true))
    on(el, 'wheel', (e) => this.onWheel(e), { passive: false })
    on(el, 'contextmenu', (e) => e.preventDefault())
    // Safari (macOS trackpad pinch, iPadOS) fires proprietary gesture events.
    on(window, 'gesturestart' as keyof WindowEventMap, (e) => this.onGesture(e as Event, 'start'), { passive: false })
    on(window, 'gesturechange' as keyof WindowEventMap, (e) => this.onGesture(e as Event, 'change'), { passive: false })
    on(window, 'gestureend' as keyof WindowEventMap, (e) => e.preventDefault(), { passive: false })
    on(window, 'keydown', (e) => {
      if (e.code === 'Space' && !isTyping(e)) {
        if (!this.space) {
          this.space = true
          this.updateCursor()
        }
        e.preventDefault()
      }
    })
    on(window, 'keyup', (e) => {
      if (e.code === 'Space') {
        this.space = false
        this.updateCursor()
      }
    })
    on(window, 'blur', () => {
      this.space = false
      this.cancel()
      this.pointers.clear()
    })
    this.cleanup.push(useStore.subscribe((s, p) => s.tool !== p.tool && this.updateCursor()))
    this.updateCursor()
  }

  destroy() {
    this.cleanup.forEach((f) => f())
  }

  /* ---------- helpers ---------- */

  private local(e: { clientX: number; clientY: number }): [number, number] {
    const r = this.el.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }

  private world(sx: number, sy: number): Point {
    return toWorld(S().viewport, sx, sy)
  }

  /** What a press at this screen point picks: a slide's name tag, else the top-most thing there. */
  private pickAt(sx: number, sy: number, pointerType: string) {
    const s = S()
    const slop = pointerType === 'touch' ? 6 : 2
    return slideTagAt(s.doc.elements, s.viewport, sx, sy, slop) ?? hitTopmost(s.doc.elements, this.world(sx, sy), this.tolerance(pointerType))
  }

  private tolerance(type: string) {
    return (type === 'touch' ? 14 : type === 'pen' ? 8 : 6) / S().viewport.zoom
  }

  private updateCursor(override?: string) {
    if (override) {
      this.el.style.cursor = override
      return
    }
    if (this.action?.kind === 'pan') this.el.style.cursor = 'grabbing'
    else if (this.space) this.el.style.cursor = 'grab'
    else this.el.style.cursor = toolCursor(S().tool)
  }

  private touchCount() {
    let n = 0
    for (const p of this.pointers.values()) if (p.type === 'touch') n++
    return n
  }

  private penDown() {
    for (const p of this.pointers.values()) if (p.type === 'pen') return true
    return false
  }

  /** Abort the current gesture and restore the board to how it was before it began. */
  cancel() {
    this.stopHold()
    clearTimeout(this.straightTimer)
    S().setLifted([])
    const a = this.action
    if (!a) return
    const s = S()
    // put back only what this gesture touched
    if (a.kind === 'move' && a.clones) s.setElementsLive(s.doc.elements.filter((el) => !a.ids.has(el.id)))
    else if (a.kind === 'move' || a.kind === 'resize') {
      const byId = new Map(a.before.filter((el) => a.ids.has(el.id)).map((el) => [el.id, el]))
      s.setElementsLive(s.doc.elements.map((el) => byId.get(el.id) ?? el))
    } else if (a.kind === 'endpoint') s.setElementsLive(s.doc.elements.map((el) => (el.id === a.id ? a.orig : el)))
    if (a.kind === 'draw' || a.kind === 'shape') s.setDraft(null)
    if (a.kind === 'shape' || a.kind === 'endpoint') s.setHovered(null)
    s.setGuides([])
    if (a.kind === 'marquee') {
      s.setMarquee(null)
      s.select(a.base)
    }
    if (a.kind === 'erase') s.setErasing([])
    this.action = null
    this.updateCursor()
  }

  /* ---------- the Pencil menu (press and hold) ---------- */

  private stopHold() {
    if (!this.hold) return
    clearTimeout(this.hold.timer)
    this.hold = null
    S().setPencilHold(null)
  }

  /** A Pencil stroke just began: if the Pencil stays still, the stroke becomes the Pencil menu. */
  private startHold(e: PointerEvent, sx: number, sy: number) {
    this.stopHold()
    const r = this.el.getBoundingClientRect()
    const at = { x: r.left + sx, y: r.top + sy }
    S().setPencilHold(at)
    const timer = window.setTimeout(() => {
      const a = this.action
      if (!this.hold || !a || a.pointerId !== e.pointerId) return this.stopHold()
      this.hold = null
      S().setPencilHold(null)
      // the dot or mark made so far goes away
      this.cancel()
      this.action = { kind: 'pencilMenu', pointerId: e.pointerId }
      S().setPencilMenu({ ...menuCenter(at.x, at.y), active: null, colors: false })
    }, HOLD_MS)
    this.hold = { pointerId: e.pointerId, sx, sy, timer }
  }

  /** The Pencil menu choice the Pencil points at (by direction from the menu's centre). */
  private pencilChoice(clientX: number, clientY: number) {
    const menu = S().pencilMenu
    return menu ? pickAt(clientX - menu.x, clientY - menu.y, menu.colors) : null
  }

  /* ---------- pointer down ---------- */

  private onDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    const s = S()
    const [sx, sy] = this.local(e)
    this.pointers.set(e.pointerId, { x: sx, y: sy, type: e.pointerType })

    if (s.editingId) {
      finishEditing()
      return
    }
    // pointerdown is prevented (to stop text selection / callouts), so blur inputs like the title manually
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body) active.blur()

    if (e.pointerType === 'pen') s.setPenMode(true)

    if (e.pointerType === 'touch') {
      if (this.penDown()) return // palm resting while the pencil is down
      if (this.touchCount() >= 2) {
        this.cancel()
        this.startPinch()
        return
      }
    } else if (this.action && this.action.pointerId !== e.pointerId) {
      // a pen or mouse takes over from any finger gesture in progress
      this.cancel()
      this.pinch = null
    }
    if (this.action) return

    // double-tap / double-click detection (works for touch and pencil too)
    const now = performance.now()
    const isDouble =
      !!this.lastDown && now - this.lastDown.t < 350 && Math.hypot(this.lastDown.x - sx, this.lastDown.y - sy) < 14
    this.lastDown = isDouble ? null : { t: now, x: sx, y: sy }

    const tool = s.tool
    const p = this.world(sx, sy)
    const fingerInPenMode = e.pointerType === 'touch' && s.penMode

    // view-only boards (and earlier versions) can only be looked around
    const readOnly = !s.doc.key || s.versionsOpen

    // a checkbox in a note or label: a click or tap ticks it (or unticks it), nothing else
    if (!readOnly && tool === 'select' && !this.space && e.button === 0 && this.tickAt(p)) {
      this.lastDown = null
      return
    }
    // Apple Pencil draws even with Select or Hand picked (fingers select and move);
    // a tap still selects, and what's already selected can still be moved or resized
    if (!readOnly && e.pointerType === 'pen' && (tool === 'select' || tool === 'hand') && !this.space && !isDouble && !this.onSelection(sx, sy, p)) {
      this.startDraw(e, p, false, { sx, sy, far: false })
      this.startHold(e, sx, sy)
      return
    }
    if (readOnly || e.button === 1 || this.space || tool === 'hand' || (fingerInPenMode && DRAWING_TOOLS.includes(tool))) {
      this.startPan(e, sx, sy)
      return
    }

    // holding the Pencil still where it starts a mark opens the Pencil menu
    if (e.pointerType === 'pen' && !isDouble && (tool === 'pen' || tool === 'highlighter' || tool === 'eraser' || tool === 'rect' || tool === 'ellipse' || tool === 'arrow' || tool === 'line')) {
      queueMicrotask(() => {
        const a = this.action
        if (a && a.pointerId === e.pointerId && (a.kind === 'draw' || a.kind === 'erase' || a.kind === 'shape')) this.startHold(e, sx, sy)
      })
    }

    switch (tool) {
      case 'select':
        this.downSelect(e, sx, sy, p, isDouble, fingerInPenMode)
        break
      case 'pen':
      case 'highlighter':
        this.startDraw(e, p, tool === 'highlighter')
        break
      case 'eraser': {
        this.action = { kind: 'erase', pointerId: e.pointerId, last: p, hits: new Set() }
        this.eraseAlong(p, p, e.pointerType)
        break
      }
      case 'rect':
      case 'ellipse': {
        let start = p
        const opts = this.snapOpts(e)
        if (opts) {
          const targets = this.targetsExcluding(new Set())
          const r = snapValues(p[0], p[1], targets, this.snapTol(e.pointerType), opts)
          start = [p[0] + r.dx, p[1] + r.dy]
          this.action = { kind: 'shape', pointerId: e.pointerId, type: tool, start, sx, sy, targets }
        } else this.action = { kind: 'shape', pointerId: e.pointerId, type: tool, start, sx, sy }
        break
      }
      case 'line':
      case 'arrow': {
        const bind = bindTarget(s.doc.elements, p, this.tolerance(e.pointerType))?.id
        this.action = { kind: 'shape', pointerId: e.pointerId, type: tool, start: p, sx, sy, bind }
        break
      }
      case 'sticky':
        createStickyAt(p[0], p[1])
        break
      case 'text': {
        const hit = this.editableAt(p, e.pointerType)
        if (hit) startEditing(hit.id)
        else createTextAt(p[0], p[1])
        break
      }
    }
  }

  /** Snapping per the menu settings; holding ⌘/Ctrl places freely. */
  private snapOpts(e: PointerEvent): SnapOptions | null {
    const s = S()
    if (e.metaKey || e.ctrlKey || (!s.snap && !s.gridSnap)) return null
    return { objects: s.snap, grid: s.gridSnap ? gridStep(s.viewport.zoom) : null }
  }

  private snapTol(pointerType: string) {
    return (pointerType === 'touch' ? 10 : pointerType === 'pen' ? 8 : 6) / S().viewport.zoom
  }

  private targetsExcluding(ids: Set<string>) {
    const v = S().viewport
    const [x0, y0] = toWorld(v, 0, 0)
    const [x1, y1] = toWorld(v, this.el.clientWidth, this.el.clientHeight)
    return snapTargets(S().doc.elements, ids, { minX: x0, minY: y0, maxX: x1, maxY: y1 })
  }

  /** Text, sticky or shape whose text should be edited at this point (inside empty shapes counts). */
  /** The web address written under a screen point, in the topmost note, text or label there. */
  private textLinkAt(sx: number, sy: number, pointerType: string) {
    const s = useStore.getState()
    const p = this.world(sx, sy)
    const top = hitTopmost(s.doc.elements, p, this.tolerance(pointerType))
    if (!top || (top.type !== 'sticky' && top.type !== 'text' && top.type !== 'rect' && top.type !== 'ellipse')) return null
    return linkAt(top, p, 4 / s.viewport.zoom)
  }

  private openTextLink(sx: number, sy: number, pointerType: string) {
    const url = this.textLinkAt(sx, sy, pointerType)
    if (url) openLink(url)
    return !!url
  }

  /** Tick or untick a checkbox under the point, if the topmost thing there has one. */
  private tickAt(p: Point) {
    const s = useStore.getState()
    const top = hitTopmost(s.doc.elements, p, this.tolerance('touch'))
    if (!top || (top.type !== 'sticky' && top.type !== 'rect' && top.type !== 'ellipse' && top.type !== 'text')) return false
    const box = checkboxAt(top, p, 6 / s.viewport.zoom)
    if (!box) return false
    const text = toggledText(top.text ?? '', box.para)
    s.commit(s.doc.elements.map((e) => (e.id === top.id ? ({ ...top, text } as El) : e)))
    return true
  }

  private editableAt(p: Point, pointerType: string) {
    const els = S().doc.elements
    const hit = hitTopmost(els, p, this.tolerance(pointerType))
    if (isEditable(hit)) return hit
    if (hit) return null
    const inside = bindTarget(els, p, 0)
    return isEditable(inside) && inside.type !== 'text' ? inside : null
  }

  private startPan(e: PointerEvent, sx: number, sy: number) {
    this.action = {
      kind: 'pan',
      pointerId: e.pointerId,
      sx,
      sy,
      vp: S().viewport,
      touch: e.pointerType === 'touch',
      moved: false,
    }
    this.updateCursor()
  }

  private startPinch() {
    const touches = [...this.pointers.entries()].filter(([, p]) => p.type === 'touch').slice(-2)
    const [[ida, a], [idb, b]] = touches
    this.pinch = {
      ids: [ida, idb],
      dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      vp: S().viewport,
    }
  }

  private downSelect(e: PointerEvent, sx: number, sy: number, p: Point, isDouble: boolean, fingerInPenMode: boolean) {
    const s = S()
    const sel = selectedElements(s)

    // 1. resize / endpoint handles
    if (sel.length) {
      const slop = e.pointerType === 'touch' ? 22 : e.pointerType === 'pen' ? 14 : 9
      const h = hitHandle(getHandles(sel, s.viewport), sx, sy, slop)
      if (h) {
        const before = s.doc.elements
        if (h.id === 'p1' || h.id === 'p2') {
          const orig = sel[0] as LineEl
          this.action = { kind: 'endpoint', pointerId: e.pointerId, which: h.id === 'p1' ? 1 : 2, id: orig.id, before, sx, sy, orig }
        } else {
          this.action = {
            kind: 'resize',
            pointerId: e.pointerId,
            handle: h.id,
            sx,
            sy,
            box: geometricBounds(sel)!,
            before,
            orig: new Map(sel.map((x) => [x.id, x])),
            ids: new Set(sel.map((x) => x.id)),
            lockAspect: sel.length === 1 && (sel[0].type === 'text' || sel[0].type === 'image' || sel[0].type === 'slide'),
          }
        }
        this.updateCursor(h.cursor)
        return
      }
    }

    const hit = this.pickAt(sx, sy, e.pointerType)

    // 2. double click / tap: edit text or a label, or create text on empty canvas
    if (isDouble) {
      // double-click inside a group picks just that item (double-click again to edit it)
      if (hit?.group && !(s.selectedIds.length === 1 && s.selectedIds[0] === hit.id)) {
        s.select([hit.id])
        return
      }
      if (hit?.type === 'link') {
        openLink(hit.url)
        return
      }
      if (hit?.type === 'image') {
        startCrop(hit.id)
        return
      }
      const editable = this.editableAt(p, e.pointerType)
      if (editable) {
        startEditing(editable.id)
        return
      }
      if (!hit) {
        createTextAt(p[0], p[1])
        return
      }
    }

    // 3. press on an element (or inside a multi-selection frame): select + start moving
    const frame = sel.length > 1 ? selectionFrame(sel, s.viewport) : null
    const inFrame = !!frame && pointInBox([sx, sy], frame)
    if (hit || (inFrame && !e.shiftKey)) {
      let ids = s.selectedIds
      const wasSelected = !!hit && ids.includes(hit.id)
      // clicking a grouped item takes the whole group, unless you're already inside that group
      const inside = !!hit?.group && sel.length === 1 && sel[0].group === hit.group
      const target = hit ? (inside ? [hit.id] : groupOf(s.doc.elements, hit.id)) : []
      if (hit && e.shiftKey) {
        ids = wasSelected ? ids.filter((id) => !target.includes(id)) : [...new Set([...ids, ...target])]
      } else if (hit && !wasSelected && !inFrame) {
        ids = target
      }
      s.select(ids)
      if (!ids.length) return
      this.action = {
        kind: 'move',
        pointerId: e.pointerId,
        sx,
        sy,
        start: p,
        before: s.doc.elements,
        orig: new Map(s.doc.elements.filter((el) => ids.includes(el.id)).map((el) => [el.id, el])),
        clones: false,
        ids: new Set(ids),
        moved: false,
        clickedId: hit?.id ?? null,
        wasSelected,
        alt: e.altKey,
      }
      return
    }

    // 4. empty canvas: fingers pan once a pencil is in use; otherwise draw a selection marquee
    if (fingerInPenMode) {
      this.startPan(e, sx, sy)
      return
    }
    const base = e.shiftKey ? s.selectedIds : []
    s.select(base)
    this.action = { kind: 'marquee', pointerId: e.pointerId, start: p, base, sx, sy, moved: false }
  }

  /** Whether a press lands on the current selection: one of its handles, its frame, or a selected item. */
  private onSelection(sx: number, sy: number, p: Point) {
    const s = S()
    const sel = selectedElements(s)
    if (!sel.length) return false
    if (hitHandle(getHandles(sel, s.viewport), sx, sy, 14)) return true
    const frame = sel.length > 1 ? selectionFrame(sel, s.viewport) : null
    if (frame && pointInBox([sx, sy], frame)) return true
    const tag = slideTagAt(s.doc.elements, s.viewport, sx, sy, 2)
    if (tag && s.selectedIds.includes(tag.id)) return true
    return sel.some((el) => hitTest(el, p, this.tolerance('pen')))
  }

  private straightTimer = 0
  /** After a moment of holding still, a stroke that looks like a line, circle or rectangle settles into a clean one. */
  private armStraighten(a: Extract<Action, { kind: 'draw' }>) {
    clearTimeout(this.straightTimer)
    this.straightTimer = window.setTimeout(() => {
      if (this.action !== a || a.straight || (a.tap && !a.tap.far)) return
      const shape = recognize(a.el.points, S().viewport.zoom)
      const el = shape && straightened(a.el, shape)
      if (!el) return
      a.straight = el
      S().setDraft(el)
      play('place')
    }, STRAIGHTEN_MS)
  }

  private startDraw(e: PointerEvent, p: Point, highlight = false, tap?: { sx: number; sy: number; far: boolean }) {
    const s = S()
    const real = e.pointerType === 'pen' && !highlight
    const el: FreedrawEl = {
      id: newElementId(),
      type: 'freedraw',
      color: highlight ? s.style.highlightColor : s.style.color,
      size: s.style.size,
      pressure: real,
      points: [[p[0], p[1], pressureOf(e)]],
      ...(highlight ? { highlight: true } : {}),
    }
    this.action = { kind: 'draw', pointerId: e.pointerId, el, tap }
    s.setDraft(el)
  }

  /* ---------- pointer move ---------- */

  private onMove(e: PointerEvent) {
    const info = this.pointers.get(e.pointerId)
    const [sx, sy] = this.local(e)
    if (info) {
      info.x = sx
      info.y = sy
      // a drag is not the first half of a double-click
      if (this.lastDown && Math.hypot(this.lastDown.x - sx, this.lastDown.y - sy) > 14) this.lastDown = null
    }

    if (this.pinch) {
      if (this.pinch.ids.includes(e.pointerId)) this.updatePinch()
      return
    }

    if (this.hold && this.hold.pointerId === e.pointerId && Math.hypot(sx - this.hold.sx, sy - this.hold.sy) > HOLD_SLOP) this.stopHold()

    const a = this.action
    if (!a) {
      this.hover(e, sx, sy)
      return
    }
    if (a.pointerId !== e.pointerId) return
    e.preventDefault()
    const s = S()

    if (a.kind === 'pencilMenu') {
      const menu = s.pencilMenu
      if (!menu) return
      const active = this.pencilChoice(e.clientX, e.clientY)
      // the colours fan out while the Pencil is on the colour segment or a colour; back in the middle they fold away
      const colors = active === 'color' || (active?.startsWith('c:') ?? false)
      if (menu.active !== active || menu.colors !== colors) s.setPencilMenu({ ...menu, active, colors })
      return
    }

    switch (a.kind) {
      case 'pan': {
        if (Math.hypot(sx - a.sx, sy - a.sy) > DRAG_THRESHOLD) a.moved = true
        s.setViewport({ ...a.vp, x: a.vp.x + sx - a.sx, y: a.vp.y + sy - a.sy })
        break
      }
      case 'draw': {
        // straightened: the clean shape stays until the stroke ends
        if (a.straight) break
        if (a.tap && !a.tap.far && Math.hypot(sx - a.tap.sx, sy - a.tap.sy) > 6) a.tap.far = true
        const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
        const list = events.length ? events : [e]
        const pts: StrokePoint[] = a.el.points.slice()
        for (const ev of list) {
          const [lx, ly] = this.local(ev)
          const [wx, wy] = this.world(lx, ly)
          const last = pts[pts.length - 1]
          if (Math.abs(last[0] - wx) < 0.05 && Math.abs(last[1] - wy) < 0.05) continue
          pts.push([wx, wy, pressureOf(ev)])
        }
        a.el = { ...a.el, points: pts }
        s.setDraft(a.el)
        // hold still at the end of a stroke and it straightens (moving on starts the wait again)
        if (!a.still || Math.hypot(sx - a.still.sx, sy - a.still.sy) > STILL_PX) {
          a.still = { sx, sy }
          this.armStraighten(a)
        }
        break
      }
      case 'shape': {
        if (Math.hypot(sx - a.sx, sy - a.sy) < DRAG_THRESHOLD) return
        let end = this.world(sx, sy)
        const opts = this.snapOpts(e)
        if ((a.type === 'rect' || a.type === 'ellipse') && opts && !e.shiftKey) {
          a.targets ??= this.targetsExcluding(new Set())
          const r = snapValues(end[0], end[1], a.targets, this.snapTol(e.pointerType), opts)
          end = [end[0] + r.dx, end[1] + r.dy]
          const box = normalizeBox(a.start[0], a.start[1], end[0], end[1])
          s.setGuides(opts.objects ? guidesFor(box, a.targets, { x: [a.start[0], end[0]], y: [a.start[1], end[1]] }) : [])
        } else s.setGuides([])
        const draft = this.shapeFromDrag(a.type, a.start, end, e.shiftKey)
        if (draft.type === 'line' || draft.type === 'arrow') {
          const target = bindTarget(s.doc.elements, [draft.x2, draft.y2], this.tolerance(e.pointerType), a.bind)
          if (a.bind) draft.start = a.bind
          if (target) draft.end = target.id
          s.setHovered(target?.id ?? null)
          s.setDraft(resolveDraftLine(draft, s.doc.elements))
        } else s.setDraft(draft)
        break
      }
      case 'marquee': {
        if (!a.moved && Math.hypot(sx - a.sx, sy - a.sy) < DRAG_THRESHOLD) return
        a.moved = true
        const p = this.world(sx, sy)
        const box = normalizeBox(a.start[0], a.start[1], p[0], p[1])
        s.setMarquee(box)
        const inside = s.doc.elements
          .filter((el) => {
            const b = geometricBounds([el])!
            return b.minX >= box.minX && b.maxX <= box.maxX && b.minY >= box.minY && b.maxY <= box.maxY
          })
          .map((el) => el.id)
        const ids = [...new Set([...a.base, ...withGroups(s.doc.elements, inside)])]
        if (ids.length !== s.selectedIds.length || ids.some((id, i) => id !== s.selectedIds[i])) s.select(ids)
        break
      }
      case 'move': {
        if (!a.moved) {
          if (Math.hypot(sx - a.sx, sy - a.sy) < DRAG_THRESHOLD) return
          a.moved = true
          // arrows dragged away from what they're attached to let go of it
          for (const [id, el] of a.orig) {
            if (el.type !== 'arrow' && el.type !== 'line') continue
            const keepStart = !el.start || a.ids.has(el.start)
            const keepEnd = !el.end || a.ids.has(el.end)
            if (keepStart && keepEnd) continue
            const next = { ...el }
            if (!keepStart) delete next.start
            if (!keepEnd) delete next.end
            a.orig.set(id, next)
          }
          if (a.alt) {
            // option/alt-drag duplicates the selection and drags the copies
            const clones = cloneWithNewIds([...a.orig.values()], 0, 0)
            a.orig = new Map(clones.map((c) => [c.id, c]))
            a.ids = new Set(clones.map((c) => c.id))
            a.clones = true
            s.setElementsLive([...s.doc.elements, ...clones])
            s.select([...a.ids])
          }
          // what's being dragged lifts off the board a little
          s.setLifted([...a.ids])
        }
        const p = this.world(sx, sy)
        let dx = p[0] - a.start[0]
        let dy = p[1] - a.start[1]
        const opts = this.snapOpts(e)
        if (opts) {
          a.targets ??= this.targetsExcluding(a.ids)
          a.box ??= geometricBounds([...a.orig.values()])!
          const b = a.box
          const r = snapMove(
            { minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy },
            a.targets,
            this.snapTol(e.pointerType),
            opts,
          )
          dx += r.dx
          dy += r.dy
          s.setGuides(r.guides)
        } else s.setGuides([])
        s.setElementsLive(S().doc.elements.map((el) => (a.ids.has(el.id) ? translateEl(a.orig.get(el.id) ?? el, dx, dy) : el)))
        break
      }
      case 'resize': {
        const z = s.viewport.zoom
        const dx = (sx - a.sx) / z
        const dy = (sy - a.sy) / z
        const [fx, fy] = HANDLE_DIR[a.handle as keyof typeof HANDLE_DIR]
        const b = a.box
        let x0 = b.minX, x1 = b.maxX, y0 = b.minY, y1 = b.maxY
        if (fx === 1) x1 += dx
        if (fx === -1) x0 += dx
        if (fy === 1) y1 += dy
        if (fy === -1) y0 += dy
        const locked = e.shiftKey || a.lockAspect
        const opts = this.snapOpts(e)
        if (opts && !locked) {
          // snap the edges being dragged to other objects (or the grid)
          a.targets ??= this.targetsExcluding(a.ids)
          const ex = fx === 1 ? x1 : fx === -1 ? x0 : null
          const ey = fy === 1 ? y1 : fy === -1 ? y0 : null
          const r = snapValues(ex, ey, a.targets, this.snapTol(e.pointerType), opts)
          if (fx === 1) x1 += r.dx
          if (fx === -1) x0 += r.dx
          if (fy === 1) y1 += r.dy
          if (fy === -1) y0 += r.dy
          s.setGuides(
            !opts.objects ? [] : guidesFor(normalizeBox(x0, y0, x1, y1), a.targets, {
              x: ex === null ? [] : [fx === 1 ? x1 : x0],
              y: ey === null ? [] : [fy === 1 ? y1 : y0],
            }),
          )
        } else s.setGuides([])
        const w = b.maxX - b.minX
        const h = b.maxY - b.minY
        if (locked && fx !== 0 && fy !== 0 && w > 0 && h > 0) {
          const scx = (x1 - x0) / w
          const scy = (y1 - y0) / h
          const sc = Math.max(Math.abs(scx), Math.abs(scy))
          const nw = w * sc * Math.sign(scx || 1)
          const nh = h * sc * Math.sign(scy || 1)
          if (fx === 1) x1 = x0 + nw
          else x0 = x1 - nw
          if (fy === 1) y1 = y0 + nh
          else y0 = y1 - nh
        }
        const to: Box = { minX: x0, minY: y0, maxX: x1, maxY: y1 }
        s.setElementsLive(
          S().doc.elements.map((el) => (a.ids.has(el.id) ? scaleEl(a.orig.get(el.id) ?? el, b, to, a.lockAspect) : el)),
        )
        break
      }
      case 'endpoint': {
        const z = s.viewport.zoom
        const o = a.orig
        let nx = (a.which === 1 ? o.x1 : o.x2) + (sx - a.sx) / z
        let ny = (a.which === 1 ? o.y1 : o.y2) + (sy - a.sy) / z
        if (e.shiftKey) {
          const [ax, ay] = a.which === 1 ? [o.x2, o.y2] : [o.x1, o.y1]
          ;[nx, ny] = snapAngle(ax, ay, nx, ny)
        }
        // attach to whatever the end is dropped on (but not the shape the other end holds)
        const other = a.which === 1 ? o.end : o.start
        const target = bindTarget(S().doc.elements, [nx, ny], this.tolerance(e.pointerType), other)
        const next: LineEl = a.which === 1 ? { ...o, x1: nx, y1: ny, start: target?.id } : { ...o, x2: nx, y2: ny, end: target?.id }
        if (!next.start) delete next.start
        if (!next.end) delete next.end
        s.setHovered(target?.id ?? null)
        s.setElementsLive(S().doc.elements.map((el) => (el.id === a.id ? next : el)))
        break
      }
      case 'erase': {
        const p = this.world(sx, sy)
        this.eraseAlong(a.last, p, e.pointerType)
        a.last = p
        break
      }
    }
  }

  private hover(e: PointerEvent, sx: number, sy: number) {
    if (e.pointerType === 'touch') return
    const s = S()
    if (s.tool !== 'select' || this.space || !s.doc.key || s.versionsOpen) {
      s.setHovered(null)
      return
    }
    const sel = selectedElements(s)
    const h = sel.length ? hitHandle(getHandles(sel, s.viewport), sx, sy, 9) : null
    if (h) {
      this.updateCursor(h.cursor)
      s.setHovered(null)
      return
    }
    this.updateCursor()
    const hit = this.pickAt(sx, sy, e.pointerType)
    s.setHovered(hit && !s.selectedIds.includes(hit.id) ? hit.id : null)
  }

  private updatePinch() {
    const pz = this.pinch!
    const a = this.pointers.get(pz.ids[0])
    const b = this.pointers.get(pz.ids[1])
    if (!a || !b) return
    const dist = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1)
    const cx = (a.x + b.x) / 2
    const cy = (a.y + b.y) / 2
    const zoom = clamp(pz.vp.zoom * (dist / pz.dist), MIN_ZOOM, MAX_ZOOM)
    const wx = (pz.cx - pz.vp.x) / pz.vp.zoom
    const wy = (pz.cy - pz.vp.y) / pz.vp.zoom
    S().setViewport({ zoom, x: cx - wx * zoom, y: cy - wy * zoom })
  }

  private shapeFromDrag(type: 'rect' | 'ellipse' | 'line' | 'arrow', a: Point, b: Point, shift: boolean): El & { start?: string; end?: string } {
    const s = S()
    const base = { id: 'draft', color: s.style.color, size: s.style.size }
    if (type === 'line' || type === 'arrow') {
      const [x2, y2] = shift ? snapAngle(a[0], a[1], b[0], b[1]) : b
      return { ...base, type, x1: a[0], y1: a[1], x2, y2 }
    }
    let w = b[0] - a[0]
    let h = b[1] - a[1]
    if (shift) {
      const m = Math.max(Math.abs(w), Math.abs(h))
      w = m * Math.sign(w || 1)
      h = m * Math.sign(h || 1)
    }
    const box = normalizeBox(a[0], a[1], a[0] + w, a[1] + h)
    return {
      ...base,
      type,
      fill: s.style.fill,
      x: box.minX,
      y: box.minY,
      w: box.maxX - box.minX,
      h: box.maxY - box.minY,
    }
  }

  private eraseAlong(from: Point, to: Point, pointerType: string) {
    const a = this.action
    if (!a || a.kind !== 'erase') return
    const s = S()
    const tol = this.tolerance(pointerType) + 2 / s.viewport.zoom
    const len = Math.hypot(to[0] - from[0], to[1] - from[1])
    const steps = Math.max(1, Math.ceil(len / tol))
    let changed = false
    for (const el of s.doc.elements) {
      // the eraser leaves slide frames alone (select one and delete it instead)
      if (a.hits.has(el.id) || el.type === 'slide') continue
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const p: Point = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
        if (hitTest(el, p, tol)) {
          a.hits.add(el.id)
          changed = true
          break
        }
      }
    }
    if (changed) s.setErasing([...a.hits])
  }

  /* ---------- pointer up ---------- */

  private onUp(e: PointerEvent, cancelled = false) {
    const wasPinchMember = this.pinch?.ids.includes(e.pointerId)
    this.pointers.delete(e.pointerId)
    if (this.pinch) {
      if (wasPinchMember) {
        this.pinch = null
        // the remaining finger should not suddenly start a stroke
      }
      return
    }
    if (this.hold?.pointerId === e.pointerId) this.stopHold()
    const a = this.action
    if (!a || a.pointerId !== e.pointerId) return
    this.action = null
    const s = S()
    if (a.kind === 'move') {
      s.setLifted([])
      if (a.moved) play('drop')
    }

    if (a.kind === 'pencilMenu') {
      // lift toward a choice to pick it; lifted in the middle (or on Colour), the menu stays open to tap
      const key = cancelled ? null : this.pencilChoice(e.clientX, e.clientY)
      if (key) choosePencil(key)
      else if (s.pencilMenu) s.setPencilMenu({ ...s.pencilMenu, active: null })
      return
    }

    if (cancelled) {
      this.action = a
      this.cancel()
      return
    }
    if (a.kind === 'shape' || a.kind === 'endpoint') s.setHovered(null)
    s.setGuides([])

    switch (a.kind) {
      case 'pan':
        if (!a.moved && a.touch && s.tool === 'select') {
          const hollow = s.doc.key ? hollowAt(s.doc.elements, this.world(a.sx, a.sy)) : null
          s.select(hollow ? groupOf(s.doc.elements, hollow.id) : [])
        }
        // a tap on a video or song's picture plays it (also on view-only boards and in earlier versions)
        if (!a.moved && this.playAt(a.sx, a.sy, e.pointerType)) break
        // a tap on a web address in a note opens it (for people looking at a board, one tap)
        if (!a.moved && !s.doc.key) {
          const url = this.textLinkAt(a.sx, a.sy, e.pointerType)
          if (url) {
            openLink(url)
            break
          }
        }
        // on a view-only board, tapping something offers Like / Note (or, without feedback, opens a link card)
        if (!a.moved && !s.doc.key) {
          const hit = hitTopmost(s.doc.elements, this.world(a.sx, a.sy), this.tolerance(e.pointerType))
          const fb = useFeedback.getState()
          if (fb.board === s.doc.id && fb.on && !s.presenting) {
            const id = hit && hit.type !== 'slide' ? hit.id : null
            useFeedback.setState({ target: id && id !== fb.target ? id : null, open: null, compose: null })
          } else if (hit?.type === 'link') openLink(hit.url)
        }
        break
      case 'draw': {
        clearTimeout(this.straightTimer)
        if (a.straight) {
          s.setDraft(null)
          s.commit([...s.doc.elements, a.straight])
          break
        }
        const el = { ...a.el }
        s.setDraft(null)
        if (a.tap && !a.tap.far) {
          // a Pencil tap with Select picked: select what's there (or clear the selection), no dot
          const hit = this.pickAt(a.tap.sx, a.tap.sy, 'pen')
          s.select(hit ? groupOf(s.doc.elements, hit.id) : [])
          break
        }
        s.commit([...s.doc.elements, el])
        break
      }
      case 'shape': {
        let el = s.draft
        s.setDraft(null)
        if (!el) el = this.defaultShape(a.type, a.start)
        const final = { ...el, id: newElementId() } as El
        s.commit([...s.doc.elements, final])
        s.setTool('select')
        s.select([final.id])
        break
      }
      case 'marquee': {
        s.setMarquee(null)
        // a click (no drag) inside an empty shape picks it
        const hollow = a.moved ? null : hollowAt(s.doc.elements, a.start)
        if (hollow) {
          const unit = groupOf(s.doc.elements, hollow.id)
          s.select(e.shiftKey ? [...new Set([...a.base, ...unit])] : unit)
        }
        break
      }
      case 'move':
        if (a.moved) {
          s.commit(s.doc.elements, a.before)
        } else if (!e.shiftKey && this.playAt(a.sx, a.sy, e.pointerType)) {
          // a click on a video or song's picture plays it
        } else if (!e.shiftKey && a.wasSelected && s.selectedIds.length === 1 && this.openTextLink(a.sx, a.sy, e.pointerType)) {
          // a click on a web address in a selected note opens it (the first click just selects)
        } else if (a.clickedId && a.wasSelected && !e.shiftKey && s.selectedIds.length > 1) {
          // a click (no drag) inside a selection narrows it to what was clicked (or its group)
          const unit = groupOf(s.doc.elements, a.clickedId)
          if (unit.length !== s.selectedIds.length || unit.some((id) => !s.selectedIds.includes(id))) s.select(unit)
        }
        break
      case 'resize':
      case 'endpoint':
        if (s.doc.elements !== a.before) s.commit(s.doc.elements, a.before)
        break
      case 'erase':
        s.setErasing([])
        if (a.hits.size) s.commit(s.doc.elements.filter((el) => !a.hits.has(el.id)))
        break
    }
    this.updateCursor()
  }

  /** Play the video or song whose picture is at this screen point. */
  private playAt(sx: number, sy: number, pointerType: string) {
    const s = S()
    if (s.presenting) return false
    const elements = s.earlier?.elements ?? s.doc.elements
    const hit = hitTopmost(elements, this.world(sx, sy), this.tolerance(pointerType))
    // a voice note plays (or stops) with a tap anywhere on it
    if (hit?.type === 'voice') {
      s.select([])
      if (s.playing === hit.id) s.setPlaying(null)
      else {
        // the sound starts right here, in the tap (Safari needs that)
        startVoice(hit.asset)
        s.setPlaying(hit.id)
      }
      return true
    }
    // (videos, music and places are live on the card itself)
    return false
  }

  private defaultShape(type: 'rect' | 'ellipse' | 'line' | 'arrow', p: Point): El {
    const s = S()
    const base = { id: 'draft', color: s.style.color, size: s.style.size }
    if (type === 'line' || type === 'arrow') return { ...base, type, x1: p[0] - 60, y1: p[1], x2: p[0] + 60, y2: p[1] }
    const w = type === 'rect' ? 160 : 120
    const h = type === 'rect' ? 110 : 120
    return { ...base, type, fill: s.style.fill, x: p[0] - w / 2, y: p[1] - h / 2, w, h }
  }

  /* ---------- wheel & gestures ---------- */

  private onWheel(e: WheelEvent) {
    e.preventDefault()
    const s = S()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1
    const dx = e.deltaX * unit
    const dy = e.deltaY * unit
    const [sx, sy] = this.local(e)
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-clamp(dy, -40, 40) * 0.01)
      s.zoomTo(s.viewport.zoom * factor, [sx, sy])
      return
    }
    const v = s.viewport
    if (e.shiftKey && dx === 0) s.setViewport({ ...v, x: v.x - dy })
    else s.setViewport({ ...v, x: v.x - dx, y: v.y - dy })
  }

  private onGesture(e: Event, phase: 'start' | 'change') {
    e.preventDefault()
    if (this.touchCount() > 0) return // touch pinch is handled with pointer events
    const ge = e as Event & { scale: number; clientX: number; clientY: number }
    const s = S()
    if (phase === 'start') {
      this.gestureZoom = s.viewport.zoom
      return
    }
    s.zoomTo(this.gestureZoom * ge.scale, this.local(ge))
  }
}

export function openLink(url: string) {
  if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
}

function pressureOf(e: PointerEvent) {
  if (e.pointerType !== 'pen') return 0.5
  return e.pressure > 0 ? e.pressure : 0.5
}

function snapAngle(ax: number, ay: number, bx: number, by: number): Point {
  const len = Math.hypot(bx - ax, by - ay)
  const step = Math.PI / 12
  const ang = Math.round(Math.atan2(by - ay, bx - ax) / step) * step
  return [ax + Math.cos(ang) * len, ay + Math.sin(ang) * len]
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function isTyping(e: Event) {
  const t = e.target as HTMLElement | null
  if (!t) return false
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable
}
