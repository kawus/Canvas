export type ColorKey = 'ink' | 'gray' | 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'violet'
export type SizeKey = 's' | 'm' | 'l'
export type FillKey = 'none' | 'tint' | 'solid'
export type FontSizeKey = 's' | 'm' | 'l' | 'xl'

export type Point = [number, number]
/** x, y, pressure (0..1) */
export type StrokePoint = [number, number, number]

interface Base {
  id: string
  color: ColorKey
  /** things grouped together share this id */
  group?: string
}

export interface FreedrawEl extends Base {
  type: 'freedraw'
  points: StrokePoint[]
  size: SizeKey
  /** true when the input device reported real pressure (Apple Pencil, pen tablets) */
  pressure: boolean
  /** highlighter: wide, translucent ink */
  highlight?: boolean
}

export interface BoxEl extends Base {
  type: 'rect' | 'ellipse'
  x: number
  y: number
  w: number
  h: number
  size: SizeKey
  fill: FillKey
  /** optional label, centered and wrapped inside the shape */
  text?: string
  /** base label size; shrinks automatically when the label doesn't fit */
  fontSize?: number
}

export interface StickyEl extends Base {
  type: 'sticky'
  x: number
  y: number
  w: number
  h: number
  text: string
  fontSize: number
}

export interface ImageEl extends Base {
  type: 'image'
  x: number
  y: number
  w: number
  h: number
  /** content hash of the image data, stored separately (see assets.ts) */
  asset: string
  /** when cropped: the uncropped original, and the part shown (fractions x, y, w, h) */
  src?: string
  crop?: [number, number, number, number]
}

export interface LineEl extends Base {
  type: 'line' | 'arrow'
  x1: number
  y1: number
  x2: number
  y2: number
  size: SizeKey
  /** id of the element the start / end is attached to */
  start?: string
  end?: string
  /** optional label, sitting on the middle of the line (the line makes room for it) */
  text?: string
}

export interface TextEl extends Base {
  type: 'text'
  x: number
  y: number
  text: string
  /** absolute font size in world units */
  fontSize: number
}

/** A web link shown as a preview card (title, site, image). */
export interface LinkEl extends Base {
  type: 'link'
  x: number
  y: number
  w: number
  h: number
  url: string
  title: string
  description?: string
  site?: string
  /** preview image, stored like other images (content hash) */
  image?: string
  /** Bandcamp only: the number its player needs, e.g. "album=123" (see media.ts) */
  player?: string
}

/** A colour chip with its hex code, for moodboards. */
export interface SwatchEl extends Base {
  type: 'swatch'
  x: number
  y: number
  w: number
  h: number
  hex: string
}

/** A typeface, shown as a card with a big "Aa", its name and a sample line (see fonts.ts). */
export interface FontEl extends Base {
  type: 'font'
  x: number
  y: number
  w: number
  h: number
  /** the font's id in fonts.ts */
  font: string
  /** the sample line, in the font */
  sample?: string
}

/** A short voice recording with a play button (stored like images). */
export interface VoiceEl extends Base {
  type: 'voice'
  x: number
  y: number
  w: number
  h: number
  /** the recording, stored like images (content hash) */
  asset: string
  /** length in seconds */
  duration: number
  /** loudness along the recording, 0–1, for the little waveform */
  peaks: number[]
}

/**
 * A slide: a 16:9 part of the board that presentation mode flies between.
 * Only a frame (drawn as a dashed outline while editing); it never shows in
 * exports or previews and doesn't hold or move what's inside it.
 */
export interface SlideEl extends Base {
  type: 'slide'
  x: number
  y: number
  w: number
  h: number
  name: string
  /** place in the slideshow, lowest first */
  order: number
}

export type El = FreedrawEl | BoxEl | LineEl | TextEl | StickyEl | ImageEl | LinkEl | SwatchEl | FontEl | VoiceEl | SlideEl
/** Elements with a box that arrows can attach to */
export type FrameEl = BoxEl | StickyEl | ImageEl | TextEl | LinkEl | SwatchEl | FontEl | VoiceEl
export type ElType = El['type']

export type Tool =
  | 'select'
  | 'hand'
  | 'pen'
  | 'highlighter'
  | 'eraser'
  | 'sticky'
  | 'rect'
  | 'ellipse'
  | 'arrow'
  | 'line'
  | 'text'

export interface Viewport {
  /** screen-space offset of the world origin */
  x: number
  y: number
  zoom: number
}

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface Style {
  color: ColorKey
  size: SizeKey
  fill: FillKey
  fontSize: FontSizeKey
  stickyColor: ColorKey
  highlightColor: ColorKey
}

export interface BoardDoc {
  id: string
  title: string
  elements: El[]
  createdAt: number
  updatedAt: number
  /** set once the board's live link has been shared; shared boards collaborate live */
  shared?: boolean
  /** version (the board's updatedAt) of its link-preview picture, once shared */
  preview?: number
  /**
   * Edit key: proof that this device may change the board (owner or invited
   * editor). Boards opened from a view link have none and are read-only.
   */
  key?: string
  /** live editing on this board is paid for by a Pro owner (from the server) */
  pro?: boolean
}

export interface BoardMeta {
  id: string
  title: string
  updatedAt: number
  count: number
  /** edit key, when this device may edit the board */
  key?: string
  /** when it was opened again after being removed */
  seen?: number
}
