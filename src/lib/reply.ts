import { AccountsDown, whoIs } from "./account.ts"
import { Refused, cleanCode } from "./room.ts"
import type { User } from "./store.ts"

export const problem = (message: string, status: number) => Response.json({ error: message }, { status })

/** Runs `then` for somebody signed in, and says no to anybody else. */
export async function signedIn(request: Request, then: (user: User) => Promise<Response>): Promise<Response> {
  try {
    // A form on another site can send this site's cookie but not this type, so it can do nothing with it.
    if (request.method === "POST" && !request.headers.get("content-type")?.startsWith("application/json")) {
      return problem("Send JSON", 415)
    }
    const user = await whoIs(request)
    if (!user) return problem("Sign in with your Noctorium account to listen together", 401)
    return await then(user)
  } catch (error) {
    if (error instanceof Refused) return problem(error.message, 409)
    if (error instanceof AccountsDown) return problem("Noctorium accounts cannot be reached; try again in a moment", 503)
    console.error(error)
    return problem("Something went wrong", 500)
  }
}

export async function inRoom(request: Request, params: Promise<{ code: string }>, then: (user: User, code: string) => Promise<Response>) {
  return signedIn(request, async (user) => {
    const code = cleanCode((await params).code)
    return code ? then(user, code) : problem("There is no room with that code", 404)
  })
}
