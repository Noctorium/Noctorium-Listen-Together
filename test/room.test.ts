import assert from "node:assert/strict"
import { test } from "node:test"
import { GUEST_EVERY_MS, GUEST_HOURS, GUEST_WAITING, LEAD_MS, MOST_QUEUED, Refused, admitGuest, apply, cleanAction, cleanCode, cleanTrack, guestAdds, guestTag, newCode, newRoom, positionAt, type Action, type Room, type Track } from "../src/lib/room.ts"

const host = { id: 1, name: "Ada" }
const guest = { id: 2, name: "Bo" }
const song = (id: string, durationMs: number | null = 200_000): Track => ({
  provider: "YOUTUBE_MUSIC", id: id.padEnd(11, "x"), title: id, artist: "A", durationMs, artwork: null, url: `https://music.youtube.com/watch?v=${id.padEnd(11, "x")}`,
})

let items = 0
const act = (room: Room, action: Action, user = host, now = 0) => apply(room, action, user, now, () => `i${++items}`)
const filled = (now = 0) => ["a", "b", "c"].reduce((room, id) => act(room, { type: "add", track: song(id) }, host, now), newRoom(1, now))

test("the first song added starts, a moment ahead so everyone has it loaded", () => {
  const room = filled(1_000)
  assert.equal(room.at, 0)
  assert.equal(room.playing, true)
  assert.equal(positionAt(room, 1_000), 0)
  assert.equal(positionAt(room, 1_000 + LEAD_MS + 5_000), 5_000)
})

test("pausing keeps the place and playing carries on from it", () => {
  let room = filled(0)
  room = act(room, { type: "pause" }, host, LEAD_MS + 10_000)
  assert.equal(positionAt(room, 99_000), 10_000)
  room = act(room, { type: "play" }, host, 100_000)
  assert.equal(positionAt(room, 101_000), 11_000)
  // Pressed again, by somebody whose page had not caught up: nothing moves.
  assert.equal(act(room, { type: "play" }, host, 105_000), room)
})

test("a seek is kept inside the song", () => {
  assert.equal(act(filled(), { type: "seek", positionMs: 999_999 }).positionMs, 200_000)
  assert.equal(act(filled(), { type: "seek", positionMs: -5 }).positionMs, 0)
})

test("a song's end moves the room on once, however many say so", () => {
  const room = filled()
  const on = room.queue[0].item
  const next = act(room, { type: "ended", item: on }, guest, 201_000)
  assert.equal(next.at, 1)
  assert.equal(act(next, { type: "ended", item: on }, host, 201_050), next)
})

test("without the controls, saying a song has ended early skips nothing", () => {
  const room = act(filled(), { type: "everyone", on: false })
  assert.equal(act(room, { type: "ended", item: room.queue[0].item }, guest, 20_000), room)
  assert.equal(act(room, { type: "ended", item: room.queue[0].item }, guest, 199_000).at, 1)
  const unknown = act(act(newRoom(1, 0), { type: "add", track: song("z", null) }), { type: "everyone", on: false })
  assert.equal(act(unknown, { type: "ended", item: unknown.queue[0].item }, guest, 1e9), unknown)
})

test("the host decides who has the controls; anyone may add", () => {
  const room = act(filled(), { type: "everyone", on: false })
  for (const action of [{ type: "pause" }, { type: "next" }, { type: "seek", positionMs: 1 }, { type: "jump", item: room.queue[2].item }, { type: "remove", item: room.queue[2].item }] as Action[]) {
    assert.throws(() => act(room, action, guest), Refused, action.type)
  }
  assert.throws(() => act(filled(), { type: "everyone", on: false }, guest), Refused)
  const added = act(room, { type: "add", track: song("d"), next: true }, guest)
  // Added, but not ahead of everyone else's.
  assert.equal(added.queue.at(-1)!.title, "d")
  assert.equal(added.queue.at(-1)!.by, "Bo")
  assert.equal(act(room, { type: "add", track: song("e"), next: true }, host).queue[1].title, "e")
})

test("the end of the queue stops, and the next song added starts it again", () => {
  let room = filled()
  for (let i = 0; i < 3; i++) room = act(room, { type: "next" })
  assert.deepEqual([room.at, room.playing], [3, false])
  assert.equal(act(room, { type: "next" }).at, 3)
  room = act(room, { type: "add", track: song("d") })
  assert.deepEqual([room.at, room.playing, room.queue[room.at].title], [3, true, "d"])
})

test("previous goes back, or to the start well into a song", () => {
  const room = act(filled(), { type: "next" })
  assert.equal(act(room, { type: "previous" }, host, 1_000).at, 0)
  assert.equal(act(room, { type: "previous" }, host, 60_000).at, 1)
  assert.equal(act(filled(), { type: "previous" }).at, 0)
})

test("removing keeps on what was on, unless it was that", () => {
  const room = act(filled(), { type: "next" }, host, 0)
  const before = act(room, { type: "remove", item: room.queue[0].item }, host, 50_000)
  assert.equal(before.queue[before.at].title, "b")
  assert.equal(positionAt(before, 50_000), positionAt(room, 50_000))
  const itself = act(room, { type: "remove", item: room.queue[1].item }, host, 50_000)
  assert.equal(itself.queue[itself.at].title, "c")
  assert.equal(positionAt(itself, 50_000), 0)
})

test("a song played now goes ahead and starts, for whoever has the controls", () => {
  const room = act(filled(), { type: "everyone", on: false })
  const now = act(room, { type: "add", track: song("d"), now: true }, host, 50_000)
  assert.deepEqual([now.at, now.queue[1].title, positionAt(now, 50_000)], [1, "d", 0])
  const asked = act(room, { type: "add", track: song("d"), now: true }, guest)
  assert.deepEqual([asked.at, asked.queue.at(-1)!.title], [0, "d"])
})

test("moving keeps on what is on", () => {
  const room = act(filled(), { type: "next" })
  const titles = (r: Room) => r.queue.map((q) => q.title).join("")
  const moved = act(room, { type: "move", item: room.queue[0].item, to: 2 })
  assert.deepEqual([titles(moved), moved.queue[moved.at].title], ["bca", "b"])
  const itself = act(room, { type: "move", item: room.queue[1].item, to: 99 })
  assert.deepEqual([titles(itself), itself.queue[itself.at].title], ["acb", "b"])
  assert.equal(act(room, { type: "move", item: "gone", to: 0 }), room)
})

test("a queue has an end", () => {
  let room = newRoom(1, 0)
  for (let i = 0; i < MOST_QUEUED; i++) room = act(room, { type: "add", track: song("a") })
  assert.throws(() => act(room, { type: "add", track: song("a") }), Refused)
})

test("only songs every player can be handed safely get in", () => {
  const good = song("dQw4w9WgXcQ")
  assert.deepEqual(cleanTrack(good), good)
  for (const bad of [
    { ...good, url: "https://evil.test/watch?v=dQw4w9WgXcQ" },
    { ...good, url: "javascript:alert(1)" },
    { ...good, url: "http://music.youtube.com/watch" },
    { ...good, id: "<script>xx" },
    { ...good, provider: "constructor" },
    { ...good, provider: ["YOUTUBE_MUSIC"] },
    { ...good, title: "  " },
    null,
    "x",
  ]) assert.equal(cleanTrack(bad), null, JSON.stringify(bad))
  assert.equal(cleanTrack({ ...good, artwork: "javascript:alert(1)" })!.artwork, null)
  assert.equal(cleanTrack({ ...good, durationMs: -1 })!.durationMs, null)
  // Nothing but the fields a song has.
  assert.equal("extra" in cleanTrack({ ...good, extra: "x" })!, false)
})

test("only actions are actions", () => {
  assert.deepEqual(cleanAction({ type: "pause", extra: 1 }), { type: "pause" })
  for (const bad of [null, {}, { type: "seek" }, { type: "seek", positionMs: NaN }, { type: "jump" }, { type: "add" }, { type: "everyone", on: 1 }, { type: "hostId" }]) {
    assert.equal(cleanAction(bad), null, JSON.stringify(bad))
  }
})

test("codes are read out loud", () => {
  const code = newCode(() => 3)
  assert.equal(cleanCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `), code)
  assert.equal(cleanCode("ABC"), null)
  assert.equal(cleanCode("ABCDE0"), null)
})

test("only the host starts a party, and ending it ends every guest's pass", () => {
  assert.throws(() => act(newRoom(1, 0), { type: "party", on: true }, guest), Refused)
  const party = act(newRoom(1, 0), { type: "party", on: true })
  assert.equal(party.party, true)
  const ended = act(admitGuest(party, "key-a", "Cy", 0), { type: "party", on: false })
  assert.deepEqual(ended.guests, {})
  assert.throws(() => guestAdds(ended, "key-a", song("z"), 1, () => "g"), Refused)
  assert.deepEqual(cleanAction({ type: "party", on: true }), { type: "party", on: true })
})

test("nobody joins a room that is not having a party, or without a name", () => {
  assert.throws(() => admitGuest(newRoom(1, 0), "key-a", "Cy", 0), Refused)
  const party = act(newRoom(1, 0), { type: "party", on: true })
  assert.throws(() => admitGuest(party, "key-a", "   ", 0), Refused)
  assert.equal(admitGuest(party, "key-a", "  Cy  ", 0).guests?.["key-a"].name, "Cy")
})

test("a guest adds to the end, once every 30 seconds, with at most 5 waiting", () => {
  let room = admitGuest(act(filled(), { type: "party", on: true }), "key-a", "Cy", 0)
  room = guestAdds(room, "key-a", song("g1"), 0, () => "g1")
  const added = room.queue.at(-1)!
  assert.equal(added.by, "Cy")
  assert.equal(added.guest, guestTag("key-a"))
  assert.equal(room.at, 0, "a guest's song waits its turn")
  assert.throws(() => guestAdds(room, "key-a", song("g2"), GUEST_EVERY_MS - 1, () => "g2"), /Wait 1 seconds/)
  for (let i = 2; i <= GUEST_WAITING; i++) room = guestAdds(room, "key-a", song(`g${i}`), i * GUEST_EVERY_MS, () => `g${i}`)
  assert.throws(() => guestAdds(room, "key-a", song("g9"), 99 * GUEST_EVERY_MS, () => "g9"), /5 songs waiting/)
  // Once one of theirs has played, another may come.
  const played = { ...room, at: room.queue.findIndex((q) => q.item === "g1") }
  assert.ok(guestAdds(played, "key-a", song("g9"), 99 * GUEST_EVERY_MS, () => "g9"))
  // Another guest's pass is their own.
  assert.throws(() => guestAdds(room, "key-b", song("x"), 99 * GUEST_EVERY_MS, () => "x"), Refused)
})

test("a guest's pass runs out", () => {
  const room = admitGuest(act(newRoom(1, 0), { type: "party", on: true }), "key-a", "Cy", 0)
  assert.throws(() => guestAdds(room, "key-a", song("late"), GUEST_HOURS * 3_600_000 + 1, () => "late"), /run out/)
})

test("the host can take a guest's song out", () => {
  let room = admitGuest(act(filled(), { type: "party", on: true }), "key-a", "Cy", 0)
  room = guestAdds(room, "key-a", song("g1"), 0, () => "g1")
  assert.throws(() => act({ ...room, everyone: false }, { type: "remove", item: "g1" }, guest), Refused)
  assert.equal(act(room, { type: "remove", item: "g1" }).queue.some((q) => q.item === "g1"), false)
})