/*
 * A faster first load: panels and dialogs people open now and then (presenting, earlier
 * versions, crop, voice, All boards…) aren't part of the code a board needs to appear. Each is
 * fetched the first time it opens, and all of them quietly in the background once the board is
 * up, so they still open instantly; the offline copy (public/sw.js) saves them too.
 * Panels people type into straight away (the launcher, the link, colour, font and place pickers)
 * and the welcome tour stay in the main code, so not a single key goes astray.
 * Each panel hides itself when closed, so these wrappers only decide when to fetch it.
 */
import { lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react'
import type { Palette } from './constants'
import { loaders, panelArriving } from './panels'
import { useStore, type State } from './store'

const VoicePanel = lazy(() => loaders.voice().then((m) => ({ default: m.VoiceRecorder })))
const CropPanel = lazy(() => loaders.crop().then((m) => ({ default: m.CropOverlay })))
const LibraryPanel = lazy(() => loaders.library().then((m) => ({ default: m.LibraryDialogs })))
const VersionsPanel = lazy(() => loaders.versions().then((m) => ({ default: m.Versions })))
const PresenterPanel = lazy(() => loaders.presenter().then((m) => ({ default: m.Presenter })))
export const StatsPage = lazy(() => loaders.stats().then((m) => ({ default: m.StatsPage })))

/** Fetch a panel's code only once it's wanted; until then (and while it arrives) nothing shows. */
function Gate({ wanted, Panel }: { wanted: (s: State) => boolean; Panel: ComponentType }) {
  const open = useStore(wanted)
  return open ? (
    <Later>
      <Panel />
    </Later>
  ) : null
}

function Later({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Arriving />}>{children}</Suspense>
}

/** Shown (as nothing) while a panel's code arrives: meanwhile keys don't reach the board (keyboard.ts). */
function Arriving() {
  useEffect(() => {
    panelArriving(true)
    return () => panelArriving(false)
  }, [])
  return null
}

export const VoiceRecorder = () => <Gate wanted={(s) => s.insert === 'voice'} Panel={VoicePanel} />
export const CropOverlay = () => <Gate wanted={(s) => !!s.cropId} Panel={CropPanel} />
export const LibraryDialogs = () => <Gate wanted={(s) => !!s.panel} Panel={LibraryPanel} />
export const Versions = () => <Gate wanted={(s) => s.versionsOpen} Panel={VersionsPanel} />

export function Presenter({ palette }: { palette: Palette }) {
  return (
    <Later>
      <PresenterPanel palette={palette} />
    </Later>
  )
}
