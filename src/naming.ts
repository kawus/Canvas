import type { El } from './types'

/** What a board is called until someone names it. */
export const UNNAMED = 'Untitled'

const MAX = 40

/** The first line of some words, without a checkbox or bullet in front, cut at a word. */
function firstLine(text: string): string {
  for (const raw of text.split('\n')) {
    const line = raw
      .replace(/^\s*(\[[ xX]\]|[-*•])\s+/, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (!line) continue
    if (line.length <= MAX) return line
    const cut = line.slice(0, MAX)
    const space = cut.lastIndexOf(' ')
    return (space > MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, '') + '…'
  }
  return ''
}

const cache = new WeakMap<readonly El[], string>()

/**
 * A name for a board nobody has named, from its first words: a heading if
 * there is one, otherwise the first note or shape with writing in it, otherwise
 * the first link's title. Empty when the board has no words at all.
 */
export function autoName(elements: readonly El[]): string {
  const hit = cache.get(elements)
  if (hit !== undefined) return hit
  let name = ''
  const pick = (test: (e: El) => string | undefined) => {
    if (name) return
    for (const e of elements) {
      const words = test(e)
      if (words && (name = firstLine(words))) return
    }
  }
  pick((e) => (e.type === 'text' ? e.text : undefined))
  pick((e) => (e.type === 'sticky' || e.type === 'rect' || e.type === 'ellipse' ? e.text : undefined))
  pick((e) => (e.type === 'link' ? e.title : undefined))
  cache.set(elements, name)
  return name
}

/** Whether someone has given the board a name of its own. */
export const isNamed = (title: string) => !!title.trim() && title !== UNNAMED

/** What to call a board: its own name, or one made from its first words. */
export const boardName = (doc: { title: string; elements: readonly El[] }) =>
  isNamed(doc.title) ? doc.title : autoName(doc.elements) || UNNAMED
