import { GUEST_COOKIE, guestCookie, newPass, partyView, passIn, passKey } from "@/lib/guest"
import { problem, tooMany } from "@/lib/reply"
import { Refused, admitGuest, cleanCode, cleanTrack, guestAdds, guestOf } from "@/lib/room"
import { findSongs } from "@/lib/search"
import { change, roomState } from "@/lib/store"
import { nudge } from "@/lib/watch"

export const runtime = "nodejs"

type Context = { params: Promise<{ code: string }> }

/**
 * A party, for its guests: no account, only a name and the pass that name was given. A guest sees what is on and
 * coming, searches, and adds songs; nothing else. See admitGuest and guestAdds in lib/room.ts.
 */
async function party(request: Request, params: Context["params"], then: (code: string, key: string | null) => Promise<Response>) {
  try {
    const code = cleanCode((await params).code)
    if (!code) return problem("There is no party with that code", 404)
    if (request.method === "POST" && !request.headers.get("content-type")?.startsWith("application/json")) return problem("Send JSON", 415)
    const key = passIn(request, code)
    const who = key ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "somebody"
    if (tooMany(`guest:${who}`)) return problem("That is a lot at once; wait a moment", 429)
    return await then(code, key)
  } catch (error) {
    if (error instanceof Refused) return problem(error.message, 409)
    console.error(error)
    return problem("Something went wrong", 500)
  }
}

/** The party as a guest sees it; with `?q=`, songs found to add. */
export async function GET(request: Request, { params }: Context) {
  return party(request, params, async (code, key) => {
    const room = await roomState(code)
    if (!room) return problem("That party has ended", 404)
    const q = new URL(request.url).searchParams.get("q")
    if (q === null) return Response.json(partyView(room, key, Date.now()), { headers: { "cache-control": "no-store" } })
    if (!key || !guestOf(room, key, Date.now())) return problem("Say who you are first", 401)
    const tracks = await findSongs(q)
    return tracks ? Response.json({ tracks }) : problem("The search could not be reached", 502)
  })
}

/** `{ name }` joins the party; `{ track }` adds a song to it. */
export async function POST(request: Request, { params }: Context) {
  return party(request, params, async (code, key) => {
    const body = await request.json().catch(() => null)
    if (typeof body?.name === "string") {
      const pass = newPass()
      const room = await change(code, (room, now) => admitGuest(room, passKey(pass), body.name, now))
      return Response.json(partyView(room, passKey(pass), Date.now()), { headers: { "set-cookie": guestCookie(code, pass) } })
    }
    const track = cleanTrack(body?.track)
    if (!track) return problem("That is not a song", 400)
    if (!key) return problem("Say who you are first", 401)
    const room = await change(code, (room, now, newItem) => guestAdds(room, key, track, now, newItem))
    nudge(code)
    return Response.json(partyView(room, key, Date.now()))
  })
}

/** Leaves the party: forgets the pass on this browser. */
export async function DELETE() {
  return Response.json({ left: true }, { headers: { "set-cookie": `${GUEST_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax` } })
}
