export const dynamic = "force-dynamic"

/** The server's clock, for a listener to find out how far off their own is. */
export function GET() {
  return Response.json({ now: Date.now() }, { headers: { "cache-control": "no-store" } })
}
