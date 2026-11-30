/** Keeping one listener's player where the room is. */

/** Closer than this nobody hears; YouTube's player cannot be put much closer in any case. */
export const CLOSE_ENOUGH_MS = 350

/** A seek is itself a moment of loading: another is not tried until it has settled. */
export const SETTLE_MS = 2_500

/** What to do about a player at `actual` when the room is at `wanted`: where to put it, or null to leave it. */
export function correction(wanted: number, actual: number, sinceLastMs: number, lag: number): number | null {
  if (sinceLastMs < SETTLE_MS || Math.abs(wanted - actual) < CLOSE_ENOUGH_MS) return null
  // Aimed ahead by how long the player has been taking to start again.
  return Math.max(0, wanted + lag)
}

/** How long a player takes to start again after a seek, learnt from where it ended up. */
export function learnLag(lag: number, wanted: number, actual: number): number {
  return Math.max(0, Math.min(1_500, lag + (wanted - actual) * 0.5))
}

/** Our clock's distance from the server's, from the reading whose round trip was shortest: the least guessed at. */
export function clockOffset(readings: { sent: number; server: number; received: number }[]): number {
  const best = readings.reduce((a, b) => (b.received - b.sent < a.received - a.sent ? b : a))
  return best.server - (best.sent + best.received) / 2
}
