import { create } from 'zustand'
import { resolveBindings } from './bindings'
import { FONT_SIZE, MAX_ZOOM, MIN_ZOOM } from './constants'
import { geometricBounds, unionBounds } from './geometry'
import type { ProConfig } from './pro'
import type { Guide } from './snap'
import { emptyBoard } from './storage'
import type { BoardDoc, Box, El, Style, Tool, Viewport } from './types'


export interface PencilMenuState {
  x: number
  y: number
  active: string | null
  colors: boolean
}

export type Panel = 'boards' | 'welcome' | 'me' | 'connect' | 'scan' | 'keys' | null
export type ThemePref = 'system' | 'light' | 'dark'
/** Cloud sync state of the current board. 'idle' when cloud storage isn't available. */
export type SyncStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'offline' | 'too-large' | 'error'

/** What caused the latest change to the board's elements (used by live collaboration). */
export type ChangeKind = 'load' | 'live' | 'commit' | 'remote'

/** Another person on the same board, as seen through live collaboration. */
export interface Peer {
  id: number
  name: string
  color: string
  cursor: [number, number] | null
  selection: string[]
  draft: El | null
}

export interface ProState {
  /** null until we know whether payments are set up; false = no paywall */
  paywall: boolean | null
  /** this device has an active Pro subscription */
  active: boolean
  config: ProConfig | null
}

export interface CollabState {
  status: 'off' | 'connecting' | 'live' | 'reconnecting'
  peers: Peer[]
  canUndo: boolean
  canRedo: boolean
}

/** While collaborating, undo/redo go through the shared room so only your own changes are undone. */
let historyDelegate: { undo: () => void; redo: () => void } | null = null
export function setHistoryDelegate(d: typeof historyDelegate) {
  historyDelegate = d
}

interface Toast {
  id: number
  message: string
  /** a button in the message, e.g. Undo */
  action?: { label: string; run: () => void }
}

/** An earlier version of the open board, shown instead of it (read-only) */
export interface PastView {
  at: number
  elements: El[]
}

export interface State {
  doc: BoardDoc
  loaded: boolean
  viewport: Viewport
  tool: Tool
  style: Style
  selectedIds: string[]
  editingId: string | null
  hoveredId: string | null
  /** element being drawn but not yet committed */
  draft: El | null
  /** ids marked by the eraser during a drag */
  erasing: string[]
  marquee: Box | null
  /** smart-guide lines shown while dragging (world coordinates) */
  guides: Guide[]
  /** snap to other objects while moving / resizing / drawing */
  snap: boolean
  /** snap to the background dot grid */
  gridSnap: boolean
  /** soft sounds when things land, drop, go and tidy (off unless chosen) */
  sounds: boolean
  /** focus mode: only the board, no bars or buttons */
  focus: boolean
  /** the ⌘K launcher is open */
  launcher: boolean
  /** the video or song card playing on the board (only one at a time) */
  playing: string | null
  /** the Earlier versions panel is open (the board can't be edited meanwhile) */
  versionsOpen: boolean
  /** the earlier version being looked at, or null for the board as it is now */
  earlier: PastView | null
  /** set once an Apple Pencil / stylus is seen: fingers then pan instead of draw */
  penMode: boolean
  theme: ThemePref
  toast: Toast | null
  /** null until we know whether the cloud endpoint exists */
  cloud: boolean | null
  sync: SyncStatus
  past: El[][]
  future: El[][]
  change: ChangeKind
  /** bumped on every commit, even one that changes nothing (ends a gesture) */
  commitSeq: number
  collab: CollabState
  pro: ProState
  upgradeOpen: boolean
  /** "+" menu dialogs */
  insert: 'link' | 'color' | 'font' | 'voice' | 'place' | null
  /** dialogs: All boards, My Canvas link, pasting a link from another device, All boards after opening the link */
  panel: Panel
  /** replaying the welcome tour */
  tour: boolean
  /** the image being cropped */
  cropId: string | null
  /** items being dragged right now (they lift off the board a little) */
  lifted: string[]
  /** presenting, starting from this slide (index in slideshow order) */
  presenting: number | null
  /** the Apple Pencil is being held still: where (a ring grows there before the Pencil menu opens) */
  pencilHold: { x: number; y: number } | null
  /** the Pencil menu, open at this screen point; `active` = the choice the Pencil points at; `colors` = colour arc shown */
  pencilMenu: PencilMenuState | null

  setDoc: (doc: BoardDoc) => void
  setTitle: (title: string) => void
  /** replace elements without recording history (live drags) */
  setElementsLive: (elements: El[]) => void
  /** replace elements and record `before` as an undo step */
  commit: (elements: El[], before?: El[]) => void
  /** apply changes that arrived from other people (no history, not re-sent) */
  applyRemote: (elements: El[], title: string, updatedAt: number) => void
  setCollab: (patch: Partial<CollabState>) => void
  /** the board's live link was shared: from now on it collaborates live */
  markShared: () => void
  /** the server says whether live editing on this board is paid for */
  setDocPro: (pro: boolean) => void
  /** a link-preview picture of this version was saved */
  setPreview: (version: number) => void
  /** this device turned out not to be allowed to edit the board */
  dropKey: () => void
  setKey: (key: string) => void
  setPro: (pro: Partial<ProState>) => void
  setUpgradeOpen: (open: boolean) => void
  setInsert: (insert: 'link' | 'color' | 'font' | 'voice' | 'place' | null) => void
  setPanel: (panel: Panel) => void
  setTour: (tour: boolean) => void
  setCropId: (id: string | null) => void
  setPresenting: (from: number | null) => void
  setLifted: (ids: string[]) => void
  setPencilHold: (at: { x: number; y: number } | null) => void
  setPencilMenu: (menu: PencilMenuState | null) => void
  undo: () => void
  redo: () => void
  setTool: (tool: Tool) => void
  setStyle: (patch: Partial<Style>) => void
  select: (ids: string[]) => void
  setEditing: (id: string | null) => void
  setHovered: (id: string | null) => void
  setDraft: (el: El | null) => void
  setErasing: (ids: string[]) => void
  setMarquee: (b: Box | null) => void
  setGuides: (g: Guide[]) => void
  setSnap: (on: boolean) => void
  setGridSnap: (on: boolean) => void
  setSounds: (on: boolean) => void
  setFocus: (on: boolean) => void
  setPlaying: (id: string | null) => void
  setLauncher: (open: boolean) => void
  setVersionsOpen: (open: boolean) => void
  setEarlier: (earlier: PastView | null) => void
  setViewport: (v: Viewport) => void
  zoomTo: (zoom: number, anchor?: [number, number]) => void
  zoomToFit: () => void
  setPenMode: (on: boolean) => void
  setTheme: (t: ThemePref) => void
  showToast: (message: string, action?: Toast['action']) => void
  setCloud: (cloud: boolean) => void
  setSync: (sync: SyncStatus) => void
  deleteSelected: () => void
}

/** Called after each undo and redo with the board before and after (slides.ts shows what changed). */
let afterHistory: ((before: El[], after: El[]) => void) | null = null
export function onHistoryStep(fn: (before: El[], after: El[]) => void) {
  afterHistory = fn
}

const HISTORY_LIMIT = 200

function readTheme(): ThemePref {
  try {
    const t = localStorage.getItem('canvas-theme')
    if (t === 'light' || t === 'dark' || t === 'system') return t
  } catch {
    /* ignore */
  }
  return 'system'
}

function readStyle(): Style {
  const fallback: Style = {
    color: 'ink',
    size: 'm',
    fill: 'none',
    fontSize: 'm',
    stickyColor: 'yellow',
    highlightColor: 'yellow',
  }
  try {
    const s = JSON.parse(localStorage.getItem('canvas-style') || 'null')
    if (s && typeof s === 'object') return { ...fallback, ...s }
  } catch {
    /* ignore */
  }
  return fallback
}

function readFlag(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v === '1'
  } catch {
    return fallback
  }
}

let toastSeq = 0

export const useStore = create<State>((set, get) => ({
  doc: emptyBoard(),
  loaded: false,
  viewport: { x: 0, y: 0, zoom: 1 },
  // Select, so a stray tap or click never leaves a mark
  tool: 'select',
  style: readStyle(),
  selectedIds: [],
  editingId: null,
  hoveredId: null,
  draft: null,
  erasing: [],
  marquee: null,
  guides: [],
  snap: readFlag('canvas-snap', true),
  gridSnap: readFlag('canvas-grid', false),
  sounds: readFlag('canvas-sounds', false),
  focus: false,
  playing: null,
  launcher: false,
  versionsOpen: false,
  earlier: null,
  penMode: false,
  theme: readTheme(),
  toast: null,
  cloud: null,
  sync: 'idle',
  past: [],
  future: [],
  change: 'load',
  commitSeq: 0,
  collab: { status: 'off', peers: [], canUndo: false, canRedo: false },
  pro: { paywall: null, active: false, config: null },
  upgradeOpen: false,
  insert: null,
  panel: null,
  tour: false,
  cropId: null,
  presenting: null,
  lifted: [],
  pencilHold: null,
  pencilMenu: null,

  setDoc: (doc) =>
    set(() => ({
      doc,
      // boards open with Select (no accidental marks); view-only boards with the hand tool
      tool: doc.key ? 'select' : 'hand',
      change: 'load',
      loaded: true,
      playing: null,
      past: [],
      future: [],
      selectedIds: [],
      editingId: null,
      hoveredId: null,
      draft: null,
      erasing: [],
      marquee: null,
      guides: [],
    })),

  setTitle: (title) =>
    set((s) => ({ doc: { ...s.doc, title, updatedAt: Date.now() }, change: 'commit', commitSeq: s.commitSeq + 1 })),

  setElementsLive: (elements) =>
    set((s) => ({ doc: { ...s.doc, elements: resolveBindings(elements) }, change: 'live' })),

  commit: (input, before) =>
    set((s) => {
      const elements = resolveBindings(input)
      const prev = before ?? s.doc.elements
      if (prev === elements) return { commitSeq: s.commitSeq + 1 }
      const past = [...s.past, prev].slice(-HISTORY_LIMIT)
      return {
        doc: { ...s.doc, elements, updatedAt: Date.now() },
        past,
        future: [],
        change: 'commit',
        commitSeq: s.commitSeq + 1,
      }
    }),

  applyRemote: (elements, title, updatedAt) =>
    set((s) => {
      const ids = new Set(elements.map((e) => e.id))
      return {
        doc: { ...s.doc, elements, title, updatedAt: Math.max(updatedAt, s.doc.updatedAt) },
        change: 'remote',
        selectedIds: s.selectedIds.some((id) => !ids.has(id)) ? s.selectedIds.filter((id) => ids.has(id)) : s.selectedIds,
        hoveredId: s.hoveredId && ids.has(s.hoveredId) ? s.hoveredId : null,
      }
    }),

  setCollab: (patch) => set((s) => ({ collab: { ...s.collab, ...patch } })),

  setDocPro: (pro) => set((s) => (!!s.doc.pro === pro ? {} : { doc: { ...s.doc, pro } })),
  setPreview: (preview) => set((s) => (s.doc.preview === preview ? {} : { doc: { ...s.doc, preview } })),
  dropKey: () =>
    set((s) => {
      const doc = { ...s.doc }
      delete doc.key
      return { doc, change: 'load', selectedIds: [], editingId: null, tool: 'hand' }
    }),
  // the board turned out to be yours: leave the view-only hand tool for Select
  setKey: (key) => set((s) => ({ doc: { ...s.doc, key }, change: 'load', tool: s.tool === 'hand' ? 'select' : s.tool })),
  setPro: (pro) => set((s) => ({ pro: { ...s.pro, ...pro } })),
  setUpgradeOpen: (upgradeOpen) => set({ upgradeOpen }),
  setInsert: (insert) => set({ insert }),
  setPanel: (panel) => set({ panel }),
  setTour: (tour) => set({ tour }),
  setCropId: (cropId) => set({ cropId, editingId: null }),
  setPresenting: (presenting) => set({ presenting, playing: null, editingId: null, draft: null, marquee: null, guides: [] }),
  setPencilHold: (pencilHold) => set({ pencilHold }),
  setLifted: (lifted) => {
    if (lifted.length || get().lifted.length) set({ lifted })
  },
  setPencilMenu: (pencilMenu) => set({ pencilMenu }),

  markShared: () =>
    set((s) =>
      s.doc.shared
        ? {}
        : { doc: { ...s.doc, shared: true, updatedAt: Date.now() }, change: 'commit', commitSeq: s.commitSeq + 1 },
    ),

  undo: () => {
    const before = get().doc.elements
    if (historyDelegate) historyDelegate.undo()
    else set((s) => {
      if (!s.past.length) return {}
      const prev = s.past[s.past.length - 1]
      const ids = new Set(prev.map((e) => e.id))
      return {
        doc: { ...s.doc, elements: prev, updatedAt: Date.now() },
        past: s.past.slice(0, -1),
        future: [s.doc.elements, ...s.future],
        selectedIds: s.selectedIds.filter((id) => ids.has(id)),
        editingId: null,
        change: 'commit',
        commitSeq: s.commitSeq + 1,
      }
    })
    afterHistory?.(before, get().doc.elements)
  },

  redo: () => {
    const before = get().doc.elements
    if (historyDelegate) historyDelegate.redo()
    else set((s) => {
      if (!s.future.length) return {}
      const next = s.future[0]
      const ids = new Set(next.map((e) => e.id))
      return {
        doc: { ...s.doc, elements: next, updatedAt: Date.now() },
        past: [...s.past, s.doc.elements],
        future: s.future.slice(1),
        selectedIds: s.selectedIds.filter((id) => ids.has(id)),
        editingId: null,
        change: 'commit',
        commitSeq: s.commitSeq + 1,
      }
    })
    afterHistory?.(before, get().doc.elements)
  },

  setTool: (tool) =>
    set((s) => ({
      tool,
      selectedIds: tool === 'select' ? s.selectedIds : [],
      hoveredId: null,
    })),

  setStyle: (patch) => {
    const s = get()
    const style = { ...s.style, ...patch }
    try {
      localStorage.setItem('canvas-style', JSON.stringify(style))
    } catch {
      /* ignore */
    }
    set({ style })
    if (!s.selectedIds.length) return
    const ids = new Set(s.selectedIds)
    let changed = false
    const elements = s.doc.elements.map((el) => {
      if (!ids.has(el.id)) return el
      const next = { ...el } as El & Record<string, unknown>
      if (patch.color && el.type !== 'image' && el.type !== 'link' && el.type !== 'swatch' && el.type !== 'font' && el.type !== 'voice' && el.type !== 'slide') next.color = patch.color
      if (patch.stickyColor && el.type === 'sticky') next.color = patch.stickyColor
      if (patch.highlightColor && el.type === 'freedraw' && el.highlight) next.color = patch.highlightColor
      if (patch.size && 'size' in el) next.size = patch.size
      if (patch.fill && (el.type === 'rect' || el.type === 'ellipse')) next.fill = patch.fill
      if (patch.fontSize && (el.type === 'text' || el.type === 'sticky' || el.type === 'rect' || el.type === 'ellipse')) {
        next.fontSize = FONT_SIZE[patch.fontSize]
      }
      changed = true
      return next as El
    })
    if (changed) get().commit(elements)
  },

  select: (ids) => set({ selectedIds: ids }),
  setEditing: (id) => set({ editingId: id }),
  setHovered: (id) => {
    if (get().hoveredId !== id) set({ hoveredId: id })
  },
  setDraft: (draft) => set({ draft }),
  setErasing: (erasing) => set({ erasing }),
  setMarquee: (marquee) => set({ marquee }),
  setGuides: (guides) => {
    if (guides.length || get().guides.length) set({ guides })
  },
  setSnap: (snap) => {
    try {
      localStorage.setItem('canvas-snap', snap ? '1' : '0')
    } catch {
      /* ignore */
    }
    set({ snap })
  },
  setGridSnap: (gridSnap) => {
    try {
      localStorage.setItem('canvas-grid', gridSnap ? '1' : '0')
    } catch {
      /* ignore */
    }
    set({ gridSnap })
  },
  setFocus: (focus) => set({ focus }),
  setVersionsOpen: (versionsOpen) =>
    set(versionsOpen ? { versionsOpen, focus: false, selectedIds: [], editingId: null, draft: null, marquee: null, guides: [] } : { versionsOpen, earlier: null }),
  setEarlier: (earlier) => set({ earlier }),
  setPlaying: (playing) => set({ playing }),
  setLauncher: (launcher) => set({ launcher }),
  setSounds: (sounds) => {
    try {
      localStorage.setItem('canvas-sounds', sounds ? '1' : '0')
    } catch {
      /* ignore */
    }
    set({ sounds })
  },
  setViewport: (viewport) => set({ viewport }),

  zoomTo: (zoom, anchor) => {
    const v = get().viewport
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
    const [ax, ay] = anchor ?? [window.innerWidth / 2, window.innerHeight / 2]
    const wx = (ax - v.x) / v.zoom
    const wy = (ay - v.y) / v.zoom
    set({ viewport: { zoom: z, x: ax - wx * z, y: ay - wy * z } })
  },

  zoomToFit: () => {
    const { doc, selectedIds } = get()
    const sel = doc.elements.filter((e) => selectedIds.includes(e.id))
    const b = unionBounds(sel.length ? sel : doc.elements)
    if (!b) {
      set({ viewport: { x: 0, y: 0, zoom: 1 } })
      return
    }
    const vw = window.innerWidth
    const vh = window.innerHeight
    // margins that suit the screen: roomy on a computer, slim on a phone (where a fixed
    // 96px margin left half the screen empty), with room for the bars at the top and bottom
    const phone = vw <= 760
    const side = Math.min(96, Math.max(16, vw * 0.06))
    const top = phone ? 116 : 84
    const bottom = phone ? 92 : 96
    const w = Math.max(b.maxX - b.minX, 1)
    const h = Math.max(b.maxY - b.minY, 1)
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((vw - side * 2) / w, (vh - top - bottom) / h, 2)))
    set({
      viewport: {
        zoom,
        x: vw / 2 - ((b.minX + b.maxX) / 2) * zoom,
        y: top + (vh - top - bottom) / 2 - ((b.minY + b.maxY) / 2) * zoom,
      },
    })
  },

  setPenMode: (penMode) => {
    if (get().penMode !== penMode) set({ penMode })
  },

  setTheme: (theme) => {
    try {
      localStorage.setItem('canvas-theme', theme)
    } catch {
      /* ignore */
    }
    set({ theme })
  },

  showToast: (message, action) => set({ toast: { id: ++toastSeq, message, ...(action ? { action } : {}) } }),
  setCloud: (cloud) => {
    if (get().cloud !== cloud) set({ cloud })
  },
  setSync: (sync) => {
    if (get().sync !== sync) set({ sync })
  },

  deleteSelected: () => {
    const s = get()
    if (!s.selectedIds.length) return
    const ids = new Set(s.selectedIds)
    s.commit(s.doc.elements.filter((e) => !ids.has(e.id)))
    set({ selectedIds: [], hoveredId: null })
  },
}))

export function selectedElements(s: Pick<State, 'doc' | 'selectedIds'>) {
  if (!s.selectedIds.length) return []
  const ids = new Set(s.selectedIds)
  return s.doc.elements.filter((e) => ids.has(e.id))
}

export function selectionBox(s: Pick<State, 'doc' | 'selectedIds'>) {
  return geometricBounds(selectedElements(s))
}
