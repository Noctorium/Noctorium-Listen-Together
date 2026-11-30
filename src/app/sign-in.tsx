"use client"

import { useCallback, useEffect, useState } from "react"

export type Me = { id: number; name: string; avatar: string | null }

export async function call(path: string, init: RequestInit = {}) {
  const reply = await fetch(path, { ...init, headers: init.method === "POST" ? { "content-type": "application/json" } : {} })
  const said = await reply.json().catch(() => ({}))
  if (!reply.ok) throw Object.assign(new Error(said.error ?? "Something went wrong"), { status: reply.status })
  return { status: reply.status, said }
}

/** Who is signed in: undefined while it is being asked, null for nobody. */
export function useMe() {
  const [me, setMe] = useState<Me | null | undefined>()
  const [error, setError] = useState("")
  const refresh = useCallback(() => {
    call("/api/me")
      .then(({ said }) => setMe(said.user))
      .catch((e) => (e.status === 401 ? setMe(null) : setError(e.message)))
  }, [])
  useEffect(refresh, [refresh])
  return { me, error, refresh }
}

export function SignIn({ done }: { done: () => void }) {
  const [waiting, setWaiting] = useState<{ code: string; url: string; poll: string; interval: number } | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(async () => {
      try {
        const { status } = await call("/api/sign-in", { method: "POST", body: JSON.stringify({ poll: waiting.poll }) })
        if (status === 202) return
        clearInterval(timer)
        done()
      } catch (e: any) {
        // A moment without a connection is not the end of it; a refusal is.
        if (!e.status || e.status >= 500) return
        setWaiting(null)
        setError(e.message)
      }
    }, waiting.interval * 1000)
    return () => clearInterval(timer)
  }, [waiting, done])

  const start = async () => {
    setError("")
    try {
      setWaiting((await call("/api/sign-in", { method: "POST", body: "{}" })).said)
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <section className="card">
      <h2>Sign in to listen together</h2>
      {waiting ? (
        <>
          <p>
            Open your Noctorium account, check that it shows this code, and allow it. This page carries on by itself.
          </p>
          <p className="code">{waiting.code}</p>
          <a className="button" href={waiting.url} target="_blank" rel="noreferrer">
            Open my Noctorium account
          </a>
        </>
      ) : (
        <>
          <p className="muted">Rooms are for people with a Noctorium account. It is free, with Discord, Telegram or an email.</p>
          <button onClick={start}>Sign in with Noctorium</button>
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  )
}
