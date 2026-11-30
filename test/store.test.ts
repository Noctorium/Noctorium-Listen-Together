import assert from "node:assert/strict"
import { before, test } from "node:test"
import { db, local } from "../src/lib/db.ts"
import { Refused, type Track } from "../src/lib/room.ts"
import { act, create, leave, stillHere, touch, view } from "../src/lib/store.ts"
import { nudge, watchRoom } from "../src/lib/watch.ts"
import { clockOffset, correction, learnLag } from "../src/lib/sync.ts"

const ada = { id: 1, name: "Ada", avatar: null }
const bo = { id: 2, name: "Bo", avatar: "https://account.noctorium.xyz/avatar/x" }
const song = (n: number): Track => ({ provider: "YOUTUBE_MUSIC", id: "dQw4w9WgXcQ", title: `Song ${n}`, artist: "", durationMs: 1000, artwork: null, url: "https://music.youtube.com/watch?v=dQw4w9WgXcQ" })

before(() => {
  ;(globalThis as any).noctoriumSql = local("memory://")
})

test("a room is made, joined and left", async () => {
  const code = await create(ada)
  assert.equal(await touch(code, ada), true)
  assert.equal(await touch(code, bo), true)
  const seen = (await view(code))!
  assert.deepEqual(seen.members.map((m) => [m.name, m.host, m.avatar]), [["Ada", true, null], ["Bo", false, bo.avatar]])
  await leave(code, bo.id)
  assert.deepEqual((await view(code))!.members.map((m) => m.name), ["Ada"])
  // A stream that has not noticed yet does not bring them back.
  await stillHere(code, bo.id)
  assert.deepEqual((await view(code))!.members.map((m) => m.name), ["Ada"])
  assert.equal(await touch("AAAAAA", ada), false)
  assert.equal(await view("AAAAAA"), null)
})

test("one room each", async () => {
  const first = await create(ada)
  const second = await create(ada)
  assert.equal(await view(first), null)
  assert.ok(await view(second))
})

test("ten people adding at once lose nothing", async () => {
  const code = await create(ada)
  await Promise.all(Array.from({ length: 10 }, (_, n) => act(code, { type: "add", track: song(n) }, ada)))
  const { room, version } = (await view(code))!
  assert.equal(room.queue.length, 10)
  assert.equal(new Set(room.queue.map((q) => q.item)).size, 10)
  assert.equal(version, 11)
  await assert.rejects(act("AAAAAA", { type: "play" }, ada), Refused)
})

test("when the host goes, whoever has been there longest takes over", async () => {
  const code = await create(ada)
  await touch(code, ada)
  await touch(code, bo)
  await touch(code, { id: 3, name: "Cy", avatar: null })
  await db()`UPDATE listen_members SET seen_at = now() - interval '5 minutes' WHERE code = ${code} AND user_id = 1`
  await db()`UPDATE listen_members SET joined_at = now() - interval '1 minute' WHERE code = ${code} AND user_id = 2`
  const seen = (await view(code))!
  assert.equal(seen.room.hostId, 2)
  assert.deepEqual(seen.members.map((m) => m.name), ["Bo", "Cy"])
  // Coming back does not take it again.
  await touch(code, ada)
  assert.equal((await view(code))!.room.hostId, 2)
})

test("watchers are told of a change at once, of no change never, and of the end", async () => {
  const code = await create(bo)
  const told: (number | null)[] = []
  const stop = watchRoom(code, (v) => told.push(v && v.version))
  const until = async (length: number) => {
    for (let i = 0; i < 100 && told.length < length; i++) await new Promise((r) => setTimeout(r, 20))
  }
  nudge(code)
  await until(1)
  await act(code, { type: "add", track: song(1) }, bo)
  nudge(code)
  await until(2)
  nudge(code)
  await new Promise((r) => setTimeout(r, 1_300))
  assert.deepEqual(told, [1, 2])
  await create(bo)
  await until(3)
  assert.deepEqual(told, [1, 2, null])
  stop()
})

test("a player is left alone when close, put right when not, and not twice in a row", () => {
  assert.equal(correction(10_000, 10_200, 9_999, 0), null)
  assert.equal(correction(10_000, 8_000, 9_999, 300), 10_300)
  assert.equal(correction(10_000, 8_000, 500, 300), null)
  // It ended up 400 behind: aim 200 further ahead next time.
  assert.equal(learnLag(0, 10_000, 9_600), 200)
  assert.equal(learnLag(0, 10_000, 11_000), 0)
})

test("the clock is read from the quickest answer", () => {
  assert.equal(clockOffset([{ sent: 0, server: 9_000, received: 4_000 }, { sent: 5_000, server: 6_050, received: 5_100 }]), 1_000)
})
