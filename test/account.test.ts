import assert from "node:assert/strict"
import { createServer } from "node:http"
import { after, before, test } from "node:test"
import { AccountsDown, whoIs } from "../src/lib/account.ts"
import { signedIn, tooMany } from "../src/lib/reply.ts"

let asked = 0
let down = false
const server = createServer((request, reply) => {
  asked++
  const token = request.headers.authorization?.slice(7)
  reply.statusCode = down ? 500 : token?.startsWith("good") ? 200 : 401
  reply.end(JSON.stringify({ user: { id: token === "good2" ? 2 : 1, displayName: "Ada", avatarUrl: "/avatar/x", email: "a@noctorium.test" } }))
})

before(async () => {
  await new Promise<void>((done) => server.listen(0, done))
  process.env.ACCOUNT_URL = `http://127.0.0.1:${(server.address() as any).port}`
})
after(() => server.close())

const ask = (headers: Record<string, string>, method = "GET") => new Request("https://listen.noctorium.xyz/api/me", { method, headers })

test("the account server says who it is, and is not asked again at once", async () => {
  const user = await whoIs(ask({ authorization: "Bearer good" }))
  // Nothing more of the account than the room shows.
  assert.deepEqual(user, { id: 1, name: "Ada", avatar: `${process.env.ACCOUNT_URL}/avatar/x` })
  await whoIs(ask({ authorization: "Bearer good" }))
  assert.equal(asked, 1)
})

test("either cookie signs a browser in, and a stale one does not hide the other", async () => {
  assert.equal((await whoIs(ask({ cookie: "a=b; noctorium_session=good2" })))?.id, 2)
  assert.equal((await whoIs(ask({ cookie: "noctorium_listen=stale; noctorium_session=good2" })))?.id, 2)
  // An app's own token is never replaced by a cookie.
  assert.equal(await whoIs(ask({ authorization: "Bearer bad", cookie: "noctorium_session=good2" })), null)
})

test("nobody signed in, nothing done", async () => {
  let ran = false
  const reply = await signedIn(ask({}), async () => ((ran = true), Response.json({})))
  assert.equal(reply.status, 401)
  assert.equal((await signedIn(ask({ authorization: "Bearer forged" }), async () => Response.json({}))).status, 401)
  assert.equal(ran, false)
})

test("nobody floods a room", () => {
  for (let i = 0; i < 60; i++) assert.equal(tooMany(99, 1_000), false)
  assert.equal(tooMany(99, 1_000), true)
  assert.equal(tooMany(98, 1_000), false)
  assert.equal(tooMany(99, 20_000), false)
})

test("another site's form cannot use this site's cookie", async () => {
  const form = ask({ cookie: "noctorium_session=good2", "content-type": "application/x-www-form-urlencoded" }, "POST")
  assert.equal((await signedIn(form, async () => Response.json({}))).status, 415)
})

test("the account server being down is not being signed out", async () => {
  down = true
  await assert.rejects(whoIs(ask({ authorization: "Bearer good-new" })), AccountsDown)
  assert.equal((await signedIn(ask({ authorization: "Bearer good-new" }), async () => Response.json({}))).status, 503)
  down = false
})
