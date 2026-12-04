"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import type { Track } from "@/lib/room"
import { call } from "../sign-in"

type Song = { item: string; title: string; artist: string; artwork: string | null; by: string; mine: boolean }
type PartyView = { party: boolean; name: string | null; playing: Song | null; next: Song[]; waitMs: number }

/**
 * A party's page for its guests, opened from the code on the host's screen: a name, then songs to add. No account,
 * no player: the music plays on the host's Noctorium.
 */
export function Party({ code }: { code: string }) {
  const [view, setView] = useState<PartyView | null>(null)
  const [problem, setProblem] = useState("")
  const [gone, setGone] = useState(false)
  const [name, setName] = useState("")
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<Track[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [until, setUntil] = useState(0)
  const [, tick] = useState(0)
  const base = `/api/rooms/${code}/guest`

  const take = useCallback((next: PartyView) => {
    setView(next)
    setUntil(Date.now() + next.waitMs)
  }, [])

  const look = useCallback(() => {
    call(base)
      .then(({ said }) => take(said))
      .catch((e) => (e.status === 404 ? setGone(true) : setProblem(e.message)))
  }, [base, take])

  useEffect(() => {
    look()
    const again = setInterval(look, 5_000)
    const second = setInterval(() => tick((n) => n + 1), 1_000)
    return () => {
      clearInterval(again)
      clearInterval(second)
    }
  }, [look])

  const join = async (e: FormEvent) => {
    e.preventDefault()
    setProblem("")
    try {
      take((await call(base, { method: "POST", body: JSON.stringify({ name }) })).said)
    } catch (error: any) {
      setProblem(error.message)
    }
  }

  const search = async (e: FormEvent) => {
    e.preventDefault()
    if (!query.trim()) return
    setProblem("")
    setSearching(true)
    try {
      setFound((await call(`${base}?${new URLSearchParams({ q: query })}`)).said.tracks)
    } catch (error: any) {
      setProblem(error.message)
    } finally {
      setSearching(false)
    }
  }

  const add = async (track: Track) => {
    setProblem("")
    try {
      take((await call(base, { method: "POST", body: JSON.stringify({ track }) })).said)
      setFound(null)
      setQuery("")
    } catch (error: any) {
      setProblem(error.message)
    }
  }

  if (gone || view?.party === false) {
    return (
      <main className="narrow">
        <h1>No party here</h1>
        <p className="muted">This party has ended, or the host has not started it yet. Ask them for its code again.</p>
      </main>
    )
  }
  if (!view) return <main className="narrow"><p className="muted">One moment…</p></main>

  const wait = Math.max(0, Math.ceil((until - Date.now()) / 1000))
  const song = (s: Song) => (
    <li key={s.item}>
      <span className="song">
        {s.artwork ? <img src={s.artwork} alt="" /> : null}
        <span>
          <b>{s.title}</b>
          <small>{s.artist} · added by {s.mine ? "you" : s.by}</small>
        </span>
      </span>
    </li>
  )

  return (
    <main className="narrow">
      <h1>Party <span className="code">{code}</span></h1>
      {view.name === null ? (
        <form onSubmit={join} className="card">
          <h2>Add songs to the queue</h2>
          <p className="muted">No account needed. Your name shows next to the songs you add.</p>
          <label htmlFor="name">Your name</label>
          <div className="row">
            <input id="name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="nickname" autoFocus />
            <button disabled={!name.trim()}>Join</button>
          </div>
        </form>
      ) : (
        <form onSubmit={search} className="card">
          <h2>Hi {view.name}</h2>
          <div className="row">
            <input aria-label="Search for a song" placeholder="Search for a song" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button disabled={searching || !query.trim()}>Search</button>
          </div>
          {wait > 0 ? <p className="muted" style={{ marginTop: 10 }}>You can add another in {wait} s.</p> : null}
          {found ? (
            <ul className="list">
              {found.length === 0 ? <li className="muted">Nothing found.</li> : null}
              {found.map((t) => (
                <li key={`${t.provider}:${t.id}`}>
                  <span className="song">
                    {t.artwork ? <img src={t.artwork} alt="" /> : null}
                    <span>
                      <b>{t.title}</b>
                      <small>{t.artist}</small>
                    </span>
                  </span>
                  <button className="quiet" disabled={wait > 0} onClick={() => void add(t)} type="button">Add</button>
                </li>
              ))}
            </ul>
          ) : null}
        </form>
      )}
      {problem ? <p role="alert" className="error" style={{ marginTop: 12 }}>{problem}</p> : null}
      <section className="card">
        <h2>Playing</h2>
        {view.playing ? <ul className="list">{song(view.playing)}</ul> : <p className="muted">Nothing yet: add the first song.</p>}
        {view.next.length ? (
          <>
            <h2>Up next</h2>
            <ul className="list">{view.next.map(song)}</ul>
          </>
        ) : null}
      </section>
    </main>
  )
}
