import { cleanTrack, type Track } from "./room.ts"

/**
 * Songs to add, found by the web player's own search until Noctorium Engine takes over. YouTube only: this site's
 * player is YouTube's. The apps search for themselves and may add SoundCloud too. Null when the search is away.
 */
export async function findSongs(typed: string): Promise<Track[] | null> {
  const q = typed.trim().slice(0, 200)
  if (!q) return []
  const from = process.env.SEARCH_URL ?? "https://music.noctorium.xyz"
  const reply = await fetch(`${from}/api/music?${new URLSearchParams({ op: "search", mode: "YOUTUBE_MUSIC", q })}`, {
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null)
  if (!reply?.ok) return null
  const found = (await reply.json()).tracks ?? []
  return found
    .slice(0, 15)
    .map((t: any) => cleanTrack({ provider: t.provider, id: t.id, title: t.title, artist: t.artistLine, durationMs: t.durationMs, artwork: t.artworkUrl, url: t.sourceUrl }))
    .filter((t: Track | null): t is Track => t !== null)
}
