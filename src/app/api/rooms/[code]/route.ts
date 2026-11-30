import { inRoom, problem } from "@/lib/reply"
import { cleanAction } from "@/lib/room"
import { act, leave, touch, view } from "@/lib/store"
import { nudge } from "@/lib/watch"

export const runtime = "nodejs"

type Context = { params: Promise<{ code: string }> }

/** The room as it is, and the caller in it: for an app that cannot hold a stream open, asked every few seconds. */
export async function GET(request: Request, { params }: Context) {
  return inRoom(request, params, async (user, code) => {
    if (!(await touch(code, user))) return problem("There is no room with that code", 404)
    return Response.json(await view(code), { headers: { "cache-control": "no-store" } })
  })
}

/** Does something to the room: see Action in lib/room.ts. */
export async function POST(request: Request, { params }: Context) {
  return inRoom(request, params, async (user, code) => {
    const action = cleanAction(await request.json().catch(() => null))
    if (!action) return problem("That is not something a room does", 400)
    // Doing something in a room is being in it: their other tab may just have said they left.
    if (!(await touch(code, user))) return problem("There is no room with that code", 404)
    await act(code, action, user)
    nudge(code)
    return Response.json(await view(code))
  })
}

/** Leaves it. */
export async function DELETE(request: Request, { params }: Context) {
  return inRoom(request, params, async (user, code) => {
    await leave(code, user.id)
    nudge(code)
    return Response.json({ left: true })
  })
}
