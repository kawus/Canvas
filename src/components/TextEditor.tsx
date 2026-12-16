import { canTab, finishEditing, isEditable, nextNote, registerEditor, updateEditingText } from '../actions'
import { FONT_STACK, LINE_HEIGHT, STICKY_INK, type Palette } from '../constants'
import { toScreen } from '../handles'
import { boxTextLayout, isList, LINE_LABEL_FONT, LINE_LABEL_WRAP, lineLabelLayout, LIST_RE } from '../layout'
import { labelColor } from '../render'
import { useStore } from '../store'
import { measureText } from '../textMetrics'
import type { BoxEl, StickyEl } from '../types'
import type { CSSProperties } from 'react'
import { flushSync } from 'react-dom'

export function TextEditor({ palette }: { palette: Palette }) {
  const editingId = useStore((s) => s.editingId)
  const el = useStore((s) => s.doc.elements.find((e) => e.id === s.editingId))
  const v = useStore((s) => s.viewport)

  if (!editingId || !isEditable(el)) return null

  let style: CSSProperties
  let placeholder = 'Type something'
  if (el.type === 'text') {
    // Free text: grows with its content from the top-left corner
    const [x, y] = toScreen(v, el.x, el.y)
    const fs = el.fontSize * v.zoom
    const m = measureText(el.text, el.fontSize)
    style = {
      left: x,
      top: y,
      width: el.text ? m.width * v.zoom + fs * 1.5 : fs * 8,
      height: Math.max(m.height, el.fontSize * LINE_HEIGHT) * v.zoom,
      fontSize: fs,
      color: palette[el.color],
    }
  } else if (el.type === 'line' || el.type === 'arrow') {
    // A label on a line: centred on its middle and wrapped like lineLabelLayout, on a patch of
    // board colour so the line doesn't run through the words before the first letter makes room
    const l = lineLabelLayout(el)
    const lh = LINE_LABEL_FONT * LINE_HEIGHT
    const height = l ? l.height : lh
    // empty, it's just wide enough for its placeholder
    const width = l ? LINE_LABEL_WRAP : LINE_LABEL_FONT * 6.5
    const [x, y] = toScreen(v, (l ? l.cx : (el.x1 + el.x2) / 2) - width / 2, l ? l.top : (el.y1 + el.y2) / 2 - lh / 2)
    style = {
      left: x,
      top: y,
      width: width * v.zoom,
      height: height * v.zoom,
      fontSize: LINE_LABEL_FONT * v.zoom,
      color: palette[el.color],
      textAlign: 'center',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    }
    placeholder = 'Add a label'
  } else {
    // Sticky / shape label: centred and wrapped inside the element, mirroring boxTextLayout
    const box = el as BoxEl | StickyEl
    const l = boxTextLayout(box)
    const [x, y] = toScreen(v, l.inner.x, l.top)
    const lh = l.fontSize * LINE_HEIGHT
    const color = box.type === 'sticky' ? STICKY_INK : labelColor(box, palette)
    style = {
      left: x,
      top: y,
      width: l.inner.w * v.zoom,
      height: Math.max(l.height, lh) * v.zoom,
      fontSize: l.fontSize * v.zoom,
      color,
      // a list is written left-aligned, exactly where the finished list sits
      textAlign: isList(el.text) ? 'left' : 'center',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
    }
    placeholder = el.type === 'sticky' ? 'Write a note' : 'Add a label'
  }

  return (
    <textarea
      key={editingId}
      ref={registerEditor}
      className="text-editor"
      data-testid="text-editor"
      value={el.text ?? ''}
      spellCheck={false}
      autoCapitalize="sentences"
      autoComplete="off"
      placeholder={placeholder}
      wrap={el.type === 'text' ? 'off' : 'soft'}
      data-line={el.type === 'line' || el.type === 'arrow' ? '' : undefined}
      style={{ ...style, lineHeight: LINE_HEIGHT, fontFamily: FONT_STACK }}
      onChange={(e) => updateEditingText(e.target.value)}
      onBlur={() => finishEditing()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          finishEditing()
        } else if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.nativeEvent.isComposing && continueList(e.currentTarget)) {
          // a list keeps going: the next line starts with a box or bullet (an empty one ends the list)
          e.preventDefault()
        } else if (e.key === 'Tab' && !e.shiftKey && canTab(el) && !e.nativeEvent.isComposing) {
          // the next note or shape, beside this one and joined by a line or an arrow
          e.preventDefault()
          nextNote()
        }
      }}
    />
  )
}

/**
 * Enter on a list line: the next line starts with the same kind of mark, an empty
 * box after a ticked one ("[ ] " after "[x] "), the way writing apps do. Enter on an
 * empty item ends the list instead (the mark goes). Returns whether it handled the key.
 */
function continueList(ta: HTMLTextAreaElement) {
  const { value, selectionStart: a, selectionEnd: b } = ta
  if (a !== b) return false
  const lineStart = value.lastIndexOf('\n', a - 1) + 1
  const nl = value.indexOf('\n', a)
  const lineEnd = nl < 0 ? value.length : nl
  const line = value.slice(lineStart, lineEnd)
  const m = LIST_RE.exec(line)
  if (!m || a < lineStart + m[0].length) return false
  let next: string
  let caret: number
  if (!line.slice(m[0].length).trim()) {
    // an empty item: the list ends here
    next = value.slice(0, lineStart) + value.slice(lineEnd)
    caret = lineStart
  } else {
    const mark = m[0].replace(/\[(x|X)\]/, '[ ]').replace(/\[\]/, '[ ]')
    next = value.slice(0, a) + '\n' + mark + value.slice(a)
    caret = a + 1 + mark.length
  }
  flushSync(() => updateEditingText(next))
  ta.setSelectionRange(caret, caret)
  return true
}
