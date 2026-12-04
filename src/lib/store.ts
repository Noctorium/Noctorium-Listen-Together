import { randomBytes, randomInt } from "node:crypto"
import { db } from "./db.ts"
import { Refused, apply, newCode, newRoom, type Action, type Room } from "./room.ts"

export type User = { id: number; name: string; avatar: string | null }
export type Member = User & { host: boolean }
export type View = { code: string; version: number; now: number; room: Room; members: Member[] }

/** Streams say a listener is there every 20 seconds; missing two of those, they have left. */
export const GONE_SECONDS = 50

/** A room nobody has touched for this long is swept when the next is made. */
const KEPT_HOURS = 24

/** Makes `user`'s room, in place of any they had. */
export async function create(user: User, now = Date.now()): Promise<string> {
  const sql = db()
  await sql`DELETE FROM listen_rooms WHERE owner_id = ${user.id} OR updated_at < now() - make_interval(hours => ${KEPT_HOURS})`
  for (;;) {
    const code = newCode(randomInt)
    const made = await sql`
      INSERT INTO listen_rooms (code, owner_id, state) VALUES (${code}, ${user.id}, ${JSON.stringify(newRoom(user.id, now))})
      ON CONFLICT DO NOTHING RETURNING code
    `
    if (made.length) return code
    // Their own room, made by another tab a moment ago, rather than a code already taken.
    const [theirs] = await sql`SELECT code FROM listen_rooms WHERE owner_id = ${user.id}`
    if (theirs) return theirs.code
  }
}

/** Says `user` is in the room. False when there is no such room. */
export async function touch(code: string, user: User): Promise<boolean> {
  const there = await db()`
    INSERT INTO listen_members (code, user_id, name, avatar)
    SELECT code, ${user.id}, ${user.name}, ${user.avatar} FROM listen_rooms WHERE code = ${code}
    ON CONFLICT (code, user_id) DO UPDATE SET
      name = EXCLUDED.name, avatar = EXCLUDED.avatar,
      joined_at = CASE WHEN listen_members.seen_at < now() - make_interval(secs => ${GONE_SECONDS}) THEN now() ELSE listen_members.joined_at END,
      seen_at = now()
    RETURNING code
  `
  return there.length > 0
}

/**
 * Says `user` is still in the room -- unless they have left it, which a stream whose end has not been noticed yet
 * must not undo. Somebody who left on one of two devices is there again once the other does anything.
 */
export async function stillHere(code: string, userId: number): Promise<void> {
  await db()`UPDATE listen_members SET seen_at = now() WHERE code = ${code} AND user_id = ${userId}`
}

export async function leave(code: string, userId: number): Promise<void> {
  await db()`DELETE FROM listen_members WHERE code = ${code} AND user_id = ${userId}`
}

/** The room as it is. When its host has left, whoever has been there longest takes over. */
export async function view(code: string): Promise<View | null> {
  const sql = db()
  const [row] = await sql`SELECT state, version FROM listen_rooms WHERE code = ${code}`
  if (!row) return null
  const there = await sql`
    SELECT user_id, name, avatar FROM listen_members
    WHERE code = ${code} AND seen_at > now() - make_interval(secs => ${GONE_SECONDS}) ORDER BY joined_at, user_id
  `
  let room = row.state as Room
  let version = Number(row.version)
  const ids = there.map((m) => Number(m.user_id))
  if (ids.length && !ids.includes(room.hostId)) {
    const taken = { ...room, hostId: ids[0] }
    if (await save(code, taken, version)) {
      room = taken
      version++
    }
  }
  return {
    code,
    version,
    now: Date.now(),
    // The guests' passes stay here; their names are on the songs they added.
    room: { ...room, guests: undefined },
    members: there.map((m) => ({ id: Number(m.user_id), name: m.name, avatar: m.avatar, host: Number(m.user_id) === room.hostId })),
  }
}

async function save(code: string, room: Room, version: number): Promise<boolean> {
  const saved = await db()`
    UPDATE listen_rooms SET state = ${JSON.stringify(room)}, version = version + 1, updated_at = now()
    WHERE code = ${code} AND version = ${version} RETURNING version
  `
  return saved.length > 0
}

/** Does `action` to the room as it is at that moment, however many others are doing things to it. */
export const act = (code: string, action: Action, user: User) => change(code, (room, now, newItem) => apply(room, action, user, now, newItem))

/** Changes the room as it is at that moment, trying again while others change it too. */
export async function change(code: string, by: (room: Room, now: number, newItem: () => string) => Room): Promise<Room> {
  for (let attempt = 0; attempt < 12; attempt++) {
    const [row] = await db()`SELECT state, version FROM listen_rooms WHERE code = ${code}`
    if (!row) throw new Refused("That room has ended")
    const room = row.state as Room
    const changed = by(room, Date.now(), () => randomBytes(6).toString("base64url"))
    if (changed === room || (await save(code, changed, Number(row.version)))) return changed
    await new Promise((done) => setTimeout(done, randomInt(40)))
  }
  throw new Refused("The room is busy; try that again")
}

/** The room as it is kept, guests' passes and all: for the server only, never sent as it is. */
export async function roomState(code: string): Promise<Room | null> {
  const [row] = await db()`SELECT state FROM listen_rooms WHERE code = ${code}`
  return row ? (row.state as Room) : null
}
