import { view, type View } from "./store.ts"

/**
 * Tells everyone listening when a room changes.
 *
 * Serverless instances share nothing but the database, so each watches its rooms there, once a second and once per
 * room however many are listening through it. A change made on the same instance is told at once (`nudge`).
 */
const EVERY_MS = 1_000

type Told = (view: View | null) => void
type Watch = { told: Set<Told>; timer: NodeJS.Timeout; last: string; looking: boolean; again: boolean }

// On globalThis: next dev loads this file once per route, and the route that changes a room must reach its watchers.
const kept = globalThis as { noctoriumWatches?: Map<string, Watch> }
const watches = (kept.noctoriumWatches ??= new Map())

/** Everything but the time it was read at: what a listener would see differently. */
const face = (v: View | null) => (v ? JSON.stringify([v.version, v.members]) : "")

async function look(code: string, watch: Watch) {
  // One reading at a time, or a slow old one could be told after a newer; asked for meanwhile, it looks again.
  if (watch.looking) {
    watch.again = true
    return
  }
  watch.looking = true
  try {
    do {
      watch.again = false
      const now = await view(code)
      const seen = face(now)
      if (seen !== watch.last) {
        watch.last = seen
        for (const tell of [...watch.told]) tell(now)
      }
    } while (watch.again)
  } catch (error) {
    // The database away for a moment: the next look finds out.
    console.error("watch", error)
  } finally {
    watch.looking = false
  }
}

/** Calls `tell` at each change until the function returned is called; null when the room has ended. */
export function watchRoom(code: string, tell: Told): () => void {
  let watch = watches.get(code)
  if (!watch) {
    const made: Watch = { told: new Set(), last: "new", looking: false, again: false, timer: setInterval(() => void look(code, made), EVERY_MS) }
    watches.set(code, (watch = made))
  }
  watch.told.add(tell)
  const watching = watch
  return () => {
    watching.told.delete(tell)
    if (watching.told.size) return
    clearInterval(watching.timer)
    if (watches.get(code) === watching) watches.delete(code)
  }
}

export function nudge(code: string) {
  const watch = watches.get(code)
  if (watch) void look(code, watch)
}
