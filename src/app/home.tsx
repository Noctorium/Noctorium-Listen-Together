"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { cleanCode } from "@/lib/room"
import { SignIn, call, useMe } from "./sign-in"

export function Home() {
  const router = useRouter()
  const { me, error: meError, refresh } = useMe()
  const [typed, setTyped] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const make = async () => {
    setBusy(true)
    try {
      router.push(`/${(await call("/api/rooms", { method: "POST", body: "{}" })).said.code}`)
    } catch (e: any) {
      setError(e.message)
      setBusy(false)
    }
  }

  const join = (event: React.FormEvent) => {
    event.preventDefault()
    const code = cleanCode(typed)
    if (code) router.push(`/${code}`)
    else setError("A code is six letters and numbers")
  }

  return (
    <main className="narrow">
      <h1>Listen Together</h1>
      <p className="muted">The same song, at the same moment, wherever you both are.</p>
      {me === null && <SignIn done={refresh} />}
      {me && (
        <section className="card">
          <p>Hello, {me.name}.</p>
          <button onClick={make} disabled={busy}>Start a room</button>
          <form onSubmit={join}>
            <label htmlFor="code">Or join one</label>
            <div className="row">
              <input id="code" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Room code" autoComplete="off" autoCapitalize="characters" maxLength={9} />
              <button>Join</button>
            </div>
          </form>
        </section>
      )}
      {(error || meError) && <p role="alert" className="error">{error || meError}</p>}
    </main>
  )
}
