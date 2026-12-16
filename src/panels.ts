/** Where each panel's code comes from (see lazy.tsx), so it can be fetched ahead of time. */
export const loaders = {
  launcher: () => import('./components/Launcher'),
  insert: () => import('./components/Insert'),
  font: () => import('./components/FontPicker'),
  place: () => import('./components/PlacePicker'),
  voice: () => import('./components/VoiceRecorder'),
  crop: () => import('./components/CropOverlay'),
  library: () => import('./components/Library'),
  versions: () => import('./components/Versions'),
  presenter: () => import('./components/Presenter'),
  // the owner's numbers (/#stats): fetched only there, never in the background
  stats: () => import('./components/Stats'),
}

/** Once the board is up and the device is quiet, fetch the rest so every panel opens instantly. */
export function prefetchPanels() {
  const run = () => {
    for (const [name, load] of Object.entries(loaders)) if (name !== 'stats') void load().catch(() => {})
  }
  const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
  setTimeout(() => (idle ? idle(run, { timeout: 4000 }) : run()), 2500)
}
