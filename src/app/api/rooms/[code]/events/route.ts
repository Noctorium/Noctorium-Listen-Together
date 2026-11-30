import { inRoom, problem } from "@/lib/reply"
import { stillHere, touch, view } from "@/lib/store"
import { nudge, watchRoom } from "@/lib/watch"

export const runtime = "nodejs"
export const maxDuration = 300

const HERE_MS = 20_000
/** Ended by us a little before the platform would, so the browser reconnects cleanly rather than after an error. */
const LASTS_MS = 280_000

/** Joins the room and stays: a server-sent event with the whole room at each change. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  return inRoom(request, params, async (user, code) => {
    if (!(await touch(code, user))) return problem("There is no room with that code", 404)
    const first = await view(code)
    const encoder = new TextEncoder()
    let close = () => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (text: string) => {
          try {
            controller.enqueue(encoder.encode(text))
          } catch {
            close()
          }
        }
        const stop = watchRoom(code, (now) => {
          if (now) return send(`data: ${JSON.stringify(now)}\n\n`)
          send("event: ended\ndata: {}\n\n")
          close()
        })
        const here = setInterval(() => {
          send(": here\n\n")
          stillHere(code, user.id).catch((error) => console.error("still here", error))
        }, HERE_MS)
        const enough = setTimeout(() => close(), LASTS_MS)
        close = () => {
          close = () => {}
          stop()
          clearInterval(here)
          clearTimeout(enough)
          try {
            controller.close()
          } catch {
            // Already closed by the browser going away.
          }
        }
        request.signal.addEventListener("abort", () => close())
        send(`retry: 1000\ndata: ${JSON.stringify(first)}\n\n`)
        // The others are told somebody came without waiting for their next look.
        nudge(code)
      },
      cancel: () => close(),
    })
    return new Response(body, {
      headers: { "content-type": "text/event-stream", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" },
    })
  })
}
