import { createHash, randomBytes } from "node:crypto"
import { GUEST_EVERY_MS, GUEST_HOURS, guestOf, guestTag, type Room } from "./room.ts"

/**
 * A party guest's pass: a random token in a cookie for one room, kept in the room only by its hash. Nobody signs
 * anything, so this service still holds no key to steal; a stolen room row holds no pass that works.
 */
export const GUEST_COOKIE = "noctorium_guest"

export const newPass = () => randomBytes(24).toString("base64url")
export const passKey = (pass: string) => createHash("sha256").update(pass).digest("base64url")

/** The key of the pass this request carries for room `code`, or null. */
export function passIn(request: Request, code: string): string | null {
  const value = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${GUEST_COOKIE}=`))
    ?.slice(GUEST_COOKIE.length + 1)
  const [room, pass] = value?.split(".") ?? []
  return room === code && pass && pass.length <= 64 ? passKey(pass) : null
}

export const guestCookie = (code: string, pass: string) =>
  `${GUEST_COOKIE}=${code}.${pass}; Path=/; Max-Age=${GUEST_HOURS * 3600}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`

/** What a guest's page shows: what is on, what is coming, and how long until they may add again. */
export function partyView(room: Room, key: string | null, now: number) {
  const guest = key ? guestOf(room, key, now) : null
  const song = (q: Room["queue"][number]) => ({ item: q.item, title: q.title, artist: q.artist, artwork: q.artwork, by: q.by, mine: !!key && q.guest === guestTag(key) })
  return {
    party: !!room.party,
    name: guest?.name ?? null,
    playing: room.queue[room.at] ? song(room.queue[room.at]) : null,
    next: room.queue.slice(room.at + 1, room.at + 31).map(song),
    waitMs: guest?.lastAdd != null ? Math.max(0, GUEST_EVERY_MS - (now - guest.lastAdd)) : 0,
  }
}
