import { problem, signedIn } from "@/lib/reply"
import { cleanTrack, type Track } from "@/lib/room"

export const runtime = "nodejs"

/**
 * Songs to add, found by the web player's own search until Noctorium Engine takes over. YouTube only: this page's
 * player is YouTube's. The apps search for themselves and may add SoundCloud too.
 */
export async function GET(request: Request) {
  return signedIn(request, async () => {
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 200)
    if (!q) return Response.json({ tracks: [] })
    const from = process.env.SEARCH_URL ?? "https://music.noctorium.xyz"
    const reply = await fetch(`${from}/api/music?${new URLSearchParams({ op: "search", mode: "YOUTUBE_MUSIC", q })}`, {
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null)
    if (!reply?.ok) return problem("The search could not be reached", 502)
    const found = (await reply.json()).tracks ?? []
    const tracks = found.slice(0, 15).map((t: any) =>
      cleanTrack({ provider: t.provider, id: t.id, title: t.title, artist: t.artistLine, durationMs: t.durationMs, artwork: t.artworkUrl, url: t.sourceUrl }),
    )
    return Response.json({ tracks: tracks.filter((t: Track | null) => t !== null) })
  })
}
