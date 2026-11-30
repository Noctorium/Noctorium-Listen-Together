import { signedIn } from "@/lib/reply"
import { clearedCookie } from "@/lib/account"

export const runtime = "nodejs"

export async function GET(request: Request) {
  return signedIn(request, async (user) => Response.json({ user }, { headers: { "cache-control": "no-store" } }))
}

/** Signs this site out. An account signed in across noctorium.xyz is signed out at account.noctorium.xyz. */
export async function DELETE() {
  return Response.json({ signedOut: true }, { headers: { "set-cookie": clearedCookie() } })
}
