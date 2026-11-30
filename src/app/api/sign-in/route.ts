import { accountServer, signInCookie } from "@/lib/account"
import { problem } from "@/lib/reply"

export const runtime = "nodejs"

const json = (request: Request) => request.headers.get("content-type")?.startsWith("application/json")

/**
 * Signs a browser in as the apps are: with a code it shows, allowed on the account server's own page. The token goes
 * from that server to an httpOnly cookie here, and is never in the page.
 *
 *   {}             -> the code and the address to allow it at, and `poll`
 *   { poll }       -> 202 until it is allowed, then the cookie
 */
export async function POST(request: Request) {
  if (!json(request)) return problem("Send JSON", 415)
  const { poll } = (await request.json().catch(() => ({}))) ?? {}
  try {
    if (typeof poll !== "string") {
      // The caller's own address goes along, so the account server limits them and not this server.
      const from = request.headers.get("x-forwarded-for")
      const reply = await fetch(`${accountServer()}/api/auth/device`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(from ? { "x-forwarded-for": from } : {}) },
        body: "{}",
        signal: AbortSignal.timeout(8_000),
      })
      const said = await reply.json()
      if (!reply.ok) return problem(said.error ?? "Signing in could not be started", reply.status)
      return Response.json({ code: said.code, url: said.url, poll: said.pollToken, interval: said.interval })
    }
    const reply = await fetch(`${accountServer()}/api/auth/device/poll?token=${encodeURIComponent(poll)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    })
    const said = await reply.json()
    if (reply.status === 202) return Response.json({ waiting: true }, { status: 202 })
    if (!reply.ok || typeof said.token !== "string" || !/^[\w.-]+$/.test(said.token)) return problem(said.error ?? "Signing in failed", reply.ok ? 502 : reply.status)
    return Response.json({ signedIn: true }, { headers: { "set-cookie": signInCookie(said.token) } })
  } catch {
    return problem("Noctorium accounts cannot be reached; try again in a moment", 503)
  }
}
