import { signedIn } from "@/lib/reply"
import { create } from "@/lib/store"

export const runtime = "nodejs"

/** Makes a room. */
export async function POST(request: Request) {
  return signedIn(request, async (user) => Response.json({ code: await create(user) }, { status: 201 }))
}
