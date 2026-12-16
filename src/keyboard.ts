import {
  alignSelection,
  bringToFront,
  distributeSelection,
  type AlignMode,
  canTab,
  canvasCopyIn,
  copySelection,
  createStickyAt,
  typeIntoEditor,
  duplicateSelection,
  isEditable,
  nextNote,
  nudge,
  pasteText,
  selectAll,
  sendToBack,
  startEditing,
} from './actions'
import { isTyping } from './controller'
import { copyPictureNow } from './export'
import { importImages, openImagePicker } from './images'
import { connectMyCanvas } from './boards'
import { startCrop } from './crop'
import { groupSelection, ungroupSelection } from './groups'
import { myCanvasIn } from './library'
import { isPanelArriving } from './panels'
import { addLink, isUrl } from './moodboard'
import { useStore } from './store'
import type { Tool } from './types'

const TOOL_KEYS: Record<string, Tool> = {
  v: 'select',
  '1': 'select',
  h: 'hand',
  '2': 'hand',
  p: 'pen',
  d: 'pen',
  '3': 'pen',
  e: 'eraser',
  '4': 'eraser',
  r: 'rect',
  '5': 'rect',
  o: 'ellipse',
  '6': 'ellipse',
  a: 'arrow',
  '7': 'arrow',
  l: 'line',
  '8': 'line',
  t: 'text',
  '9': 'text',
  n: 'sticky',
}

export function startKeyboard() {
  const onKey = (e: KeyboardEvent) => {
    // ⌘K (Ctrl+K) opens the launcher from anywhere on the board, even while typing; / too when not typing
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && !useStore.getState().presenting) {
      e.preventDefault()
      useStore.getState().setLauncher(!useStore.getState().launcher)
      return
    }
    if (isTyping(e)) return
    // a panel is opening and its code hasn't arrived yet: the keys are meant for it, not the board
    if (isPanelArriving()) return
    const s = useStore.getState()
    if (s.editingId) return
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()
    if (e.key === '/' && !mod && !s.presenting && !s.insert) {
      e.preventDefault()
      s.setLauncher(true)
      return
    }
    if (e.key === '?' && !mod) {
      s.setPanel(s.panel === 'keys' ? null : 'keys')
      return
    }
    // Esc stops a video or song (on any board)
    if (e.key === 'Escape' && s.playing) {
      s.setPlaying(null)
      return
    }
    // view-only (or looking at earlier versions): just zooming around
    if (!s.doc.key || s.versionsOpen) {
      if (mod && e.shiftKey && key === 'c') {
        e.preventDefault()
        copyPictureNow()
      } else if (mod && (key === '=' || key === '+' || key === '-' || key === '0')) {
        e.preventDefault()
        s.zoomTo(key === '-' ? s.viewport.zoom / 1.25 : key === '0' ? 1 : s.viewport.zoom * 1.25)
      } else if (e.key === '!') s.zoomToFit()
      return
    }

    if (mod) {
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
      } else if (key === 'y') {
        e.preventDefault()
        s.redo()
      } else if (key === 'a') {
        e.preventDefault()
        selectAll()
      } else if (key === 'c' && e.shiftKey) {
        // copy as picture: the selection, or the whole board
        e.preventDefault()
        copyPictureNow()
      } else if (key === 'd') {
        e.preventDefault()
        duplicateSelection()
      } else if (key === 'g') {
        e.preventDefault()
        if (e.shiftKey) ungroupSelection()
        else groupSelection()
      } else if (key === '=' || key === '+') {
        e.preventDefault()
        s.zoomTo(s.viewport.zoom * 1.25)
      } else if (key === '-') {
        e.preventDefault()
        s.zoomTo(s.viewport.zoom / 1.25)
      } else if (key === '0') {
        e.preventDefault()
        s.zoomTo(1)
      }
      return
    }
    if (e.altKey) {
      // Figma-style align shortcuts; e.code because ⌥ changes e.key on macOS
      const modes: Record<string, AlignMode> = { KeyA: 'left', KeyH: 'hcenter', KeyD: 'right', KeyW: 'top', KeyV: 'vcenter', KeyS: 'bottom' }
      if (e.shiftKey && (e.code === 'KeyH' || e.code === 'KeyV')) {
        e.preventDefault()
        distributeSelection(e.code === 'KeyH' ? 'x' : 'y')
      } else if (modes[e.code] && s.selectedIds.length > 1) {
        e.preventDefault()
        alignSelection(modes[e.code])
      }
      return
    }

    // "just start typing": with the sticky tool picked, the first key makes the note (in the
    // middle of the view, or beside what's there) and goes into it, so N, type, Esc, N, type…
    // fills a board with notes. (A selected note still starts editing with Enter: letters on a
    // selection stay shortcuts, or N right after finishing a note would type into that one.)
    if (s.tool === 'sticky' && e.key.length === 1 && e.key !== ' ' && !e.isComposing) {
      e.preventDefault()
      const v = s.viewport
      createStickyAt((window.innerWidth / 2 - v.x) / v.zoom, (window.innerHeight / 2.2 - v.y) / v.zoom)
      typeIntoEditor(e.key)
      return
    }

    // Tab with one sticky note or shape selected: the next one, beside it and joined by a line or arrow
    if (e.key === 'Tab' && !e.shiftKey && s.selectedIds.length === 1) {
      const el = s.doc.elements.find((x) => x.id === s.selectedIds[0])
      if (canTab(el)) {
        e.preventDefault()
        nextNote(el.id)
        return
      }
    }

    switch (e.key) {
      case 'Backspace':
      case 'Delete':
        e.preventDefault()
        s.deleteSelected()
        return
      case 'Escape':
        if (s.playing) s.setPlaying(null)
        else if (s.focus) s.setFocus(false)
        else if (s.selectedIds.length) s.select([])
        else if (s.tool !== 'select') s.setTool('select')
        return
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        if (!s.selectedIds.length) return
        e.preventDefault()
        // on the grid, nudge by grid steps so things stay on multiples of 8
        const d = s.gridSnap ? (e.shiftKey ? 24 : 8) : e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0
        const dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0
        nudge(dx, dy)
        return
      }
      case ']':
        bringToFront()
        return
      case '[':
        sendToBack()
        return
      case '!': // shift+1
        s.zoomToFit()
        return
    }
    // ⇧2: zoom to the selection (⇧1 does too, with something selected); e.code, as ⇧2 types " or @
    if (e.shiftKey && e.code === 'Digit2' && s.selectedIds.length) {
      e.preventDefault()
      s.zoomToFit()
      return
    }
    switch (e.key) {
      case ')': // shift+0
        s.zoomTo(1)
        return
    }
    if (e.shiftKey) return
    if (key === 'i') {
      openImagePicker()
      return
    }
    // focus mode: only the board
    if (key === 'f') {
      s.setFocus(!s.focus)
      return
    }
    if (e.key === 'Enter' && s.selectedIds.length === 1) {
      const el = s.doc.elements.find((x) => x.id === s.selectedIds[0])
      if (el?.type === 'image') {
        e.preventDefault()
        startCrop(el.id)
        return
      }
      if (isEditable(el)) {
        e.preventDefault()
        startEditing(el.id)
      }
      return
    }
    const tool = TOOL_KEYS[key]
    if (tool) s.setTool(tool)
  }

  const onCopy = (e: ClipboardEvent) => {
    if (isTyping(e) || useStore.getState().editingId) return
    copySelection(e)
  }
  const onCut = (e: ClipboardEvent) => {
    if (isTyping(e) || useStore.getState().editingId) return
    if (copySelection(e)) useStore.getState().deleteSelected()
  }
  const onPaste = (e: ClipboardEvent) => {
    if (isTyping(e) || useStore.getState().editingId) return
    // your My Canvas link brings your boards here instead of becoming a link card
    const pasted = e.clipboardData?.getData('text/plain') ?? ''
    if (myCanvasIn(pasted)) {
      e.preventDefault()
      void connectMyCanvas(pasted)
      return
    }
    if (!useStore.getState().doc.key || useStore.getState().versionsOpen) return
    // things copied in Canvas (this board or another) come back as themselves
    const own = canvasCopyIn(e.clipboardData)
    if (own) {
      e.preventDefault()
      pasteText(own)
      return
    }
    const files = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'))
    if (files.length) {
      e.preventDefault()
      void importImages(files)
      return
    }
    const text = e.clipboardData?.getData('text/plain')
    if (text && isUrl(text)) {
      // a pasted web address becomes a link card (or the image it points to)
      e.preventDefault()
      void addLink(text)
    } else if (text) {
      e.preventDefault()
      pasteText(text)
    }
  }

  window.addEventListener('keydown', onKey)
  window.addEventListener('copy', onCopy)
  window.addEventListener('cut', onCut)
  window.addEventListener('paste', onPaste)
  return () => {
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('copy', onCopy)
    window.removeEventListener('cut', onCut)
    window.removeEventListener('paste', onPaste)
  }
}
