import { problem, signedIn } from "@/lib/reply"
import { findSongs } from "@/lib/search"

export const runtime = "nodejs"

/** Songs to add: see lib/search.ts. */
export async function GET(request: Request) {
  return signedIn(request, async () => {
    const tracks = await findSongs(new URL(request.url).searchParams.get("q") ?? "")
    return tracks ? Response.json({ tracks }) : problem("The search could not be reached", 502)
  })
}
