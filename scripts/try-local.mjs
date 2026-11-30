// Two made-up listeners in one room, against the local servers (`npm run dev:local` here and in
// noctorium-account-server). Says how long one's press takes to reach the other.
import assert from "node:assert/strict"

const ACCOUNT = "http://localhost:3000"
const HERE = "http://localhost:3300"
const PEOPLE = [
  { email: "ada@noctorium.test", password: "local-listening-2026", displayName: "Ada Test" },
  { email: "bo@noctorium.test", password: "local-listening-2026", displayName: "Bo Test" },
]

async function call(url, { token, ...init } = {}) {
  const reply = await fetch(url, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) } })
  return { status: reply.status, said: await reply.json().catch(() => ({})) }
}

async function tokenFor(person) {
  const login = await call(`${ACCOUNT}/api/auth/login`, { method: "POST", body: JSON.stringify(person) })
  if (login.status === 200) return login.said.token
  const made = await call(`${ACCOUNT}/api/auth/signup`, { method: "POST", body: JSON.stringify(person) })
  assert.ok(made.said.token, `signing up ${person.email}: ${JSON.stringify(made)}`)
  return made.said.token
}

async function listen(code, token, told) {
  const stop = new AbortController()
  const reply = await fetch(`${HERE}/api/rooms/${code}/events`, { headers: { authorization: `Bearer ${token}` }, signal: stop.signal })
  assert.equal(reply.status, 200)
  ;(async () => {
    let text = ""
    for await (const chunk of reply.body.pipeThrough(new TextDecoderStream())) {
      text += chunk
      for (let end; (end = text.indexOf("\n\n")) >= 0; text = text.slice(end + 2)) {
        const data = /^data: (.*)$/m.exec(text.slice(0, end))
        if (data) told(JSON.parse(data[1]))
      }
    }
  })().catch(() => {})
  return () => stop.abort()
}

const until = async (check, what) => {
  for (let i = 0; i < 500; i++) {
    if (check()) return
    await new Promise((r) => setTimeout(r, 10))
  }
  assert.fail(`waited five seconds for ${what}`)
}

const [ada, bo] = [await tokenFor(PEOPLE[0]), await tokenFor(PEOPLE[1])]

for (const [path, init] of [["/api/me"], ["/api/rooms", { method: "POST", body: "{}" }], ["/api/rooms/ABCDEF"], ["/api/rooms/ABCDEF/events"], ["/api/search?q=x"]]) {
  assert.equal((await call(HERE + path, init)).status, 401, `${path} without an account`)
}
assert.equal((await call(`${HERE}/api/rooms/ABCDEF`, { token: ada })).status, 404)

const { said: { code } } = await call(`${HERE}/api/rooms`, { method: "POST", body: "{}", token: ada })
const room = `${HERE}/api/rooms/${code}`
let adaSees, boSees
const adaLeaves = await listen(code, ada, (v) => (adaSees = v))
const boLeaves = await listen(code, bo, (v) => (boSees = v))
await until(() => adaSees?.members.length === 2 && boSees?.members.length === 2, "both to see both")

const { said: { tracks } } = await call(`${HERE}/api/search?q=daft%20punk`, { token: bo })
assert.ok(tracks.length > 3, "a search finds songs")
for (const track of tracks.slice(0, 3)) assert.equal((await call(room, { method: "POST", token: bo, body: JSON.stringify({ type: "add", track }) })).status, 200)
await until(() => adaSees.room.queue.length === 3, "Ada to see Bo's songs")

const times = []
for (let i = 0; i < 10; i++) {
  const before = boSees.version
  const started = performance.now()
  await call(room, { method: "POST", token: ada, body: JSON.stringify({ type: i % 2 ? "play" : "pause" }) })
  await until(() => boSees.version > before, "a press to reach Bo")
  times.push(Math.round(performance.now() - started))
}
console.log(`a press reaches the other in ${times.sort((a, b) => a - b)[5]} ms (median), ${times[9]} ms at most`)

assert.equal((await call(room, { method: "POST", token: ada, body: JSON.stringify({ type: "everyone", on: false }) })).status, 200)
const refused = await call(room, { method: "POST", token: bo, body: JSON.stringify({ type: "pause" }) })
assert.deepEqual([refused.status, refused.said.error], [409, "Only the host has the controls in this room"])
assert.equal((await call(room, { method: "POST", token: bo, body: JSON.stringify({ type: "everyone", on: true }) })).status, 409)
assert.equal((await call(room, { method: "POST", token: bo, body: "{bad" })).status, 400)

adaLeaves()
await call(room, { method: "DELETE", token: ada })
await until(() => boSees.members.length === 1 && boSees.members[0].host, "Bo to take over")
boLeaves()
console.log("all as it should be")
