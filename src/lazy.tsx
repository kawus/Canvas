/*
 * A faster first load: panels and dialogs people open now and then (the launcher, presenting,
 * earlier versions, the pickers…) aren't part of the code a board needs to appear. Each is
 * fetched the first time it opens, and all of them quietly in the background once the board is
 * up, so they still open instantly; the offline copy (public/sw.js) saves them too. The welcome
 * tour stays in the main code: for someone new it's the first thing they see.
 * Each panel hides itself when closed, so these wrappers only decide when to fetch it.
 */
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import type { Palette } from './constants'
import { loaders } from './panels'
import { useStore, type State } from './store'

const LauncherPanel = lazy(() => loaders.launcher().then((m) => ({ default: m.Launcher })))
const InsertPanel = lazy(() => loaders.insert().then((m) => ({ default: m.InsertDialog })))
const FontPanel = lazy(() => loaders.font().then((m) => ({ default: m.FontPicker })))
const PlacePanel = lazy(() => loaders.place().then((m) => ({ default: m.PlacePicker })))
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
  return <Suspense fallback={null}>{children}</Suspense>
}

export const Launcher = () => <Gate wanted={(s) => s.launcher} Panel={LauncherPanel} />
export const InsertDialog = () => <Gate wanted={(s) => !!s.insert} Panel={InsertPanel} />
export const FontPicker = () => <Gate wanted={(s) => s.insert === 'font'} Panel={FontPanel} />
export const PlacePicker = () => <Gate wanted={(s) => s.insert === 'place'} Panel={PlacePanel} />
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
