"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { positionAt, type Action, type Track } from "@/lib/room"
import type { View } from "@/lib/store"
import { clockOffset } from "@/lib/sync"
import { Player } from "./player"
import { SignIn, call, useMe, type Me } from "./sign-in"

export function Listen({ code }: { code: string }) {
  const { me, error, refresh } = useMe()
  if (error) return <main className="narrow"><p role="alert" className="error">{error}</p></main>
  if (me === undefined) return <main className="narrow"><p className="muted">One moment…</p></main>
  if (me === null) return <main className="narrow"><h1>Room {code}</h1><SignIn done={refresh} /></main>
  return <Room code={code} me={me} />
}

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`

async function findOffset(): Promise<number> {
  const readings = []
  for (let i = 0; i < 5; i++) {
    const sent = Date.now()
    const { said } = await call("/api/time")
    readings.push({ sent, server: said.now, received: Date.now() })
  }
  return clockOffset(readings)
}

function Room({ code, me }: { code: string; me: Me }) {
  const [view, setView] = useState<View | null>(null)
  const [problem, setProblem] = useState("")
  const [over, setOver] = useState("")
  const [joined, setJoined] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [live, setLive] = useState(false)
  const [volume, setVolume] = useState(70)
  const [tick, setTick] = useState(0)
  const offset = useRef(0)
  const player = useRef<Player | null>(null)
  const mount = useRef<HTMLDivElement>(null)

  const take = useCallback((next: View) => setView((old) => (old && old.version > next.version ? old : next)), [])

  const act = useCallback(
    async (action: Action) => {
      setProblem("")
      try {
        take((await call(`/api/rooms/${code}`, { method: "POST", body: JSON.stringify(action) })).said)
      } catch (e: any) {
        setProblem(e.message)
      }
    },
    [code, take],
  )

  useEffect(() => {
    if (!joined) return
    let stopped = false
    let events: EventSource | undefined
    findOffset()
      .then((found) => (offset.current = found))
      // Nothing else to go on: our own clock.
      .catch(() => {})
      .finally(() => {
        if (stopped) return
        events = new EventSource(`/api/rooms/${code}/events`)
        events.onopen = () => setLive(true)
        events.onmessage = (e) => take(JSON.parse(e.data))
        events.addEventListener("ended", () => {
          events?.close()
          setOver("This room has ended.")
        })
        events.onerror = () => {
          setLive(false)
          // It reconnects by itself unless it was refused outright; then, ask why.
          if (events?.readyState === EventSource.CLOSED) {
            call(`/api/rooms/${code}`)
              .then(() => setProblem("The connection to the room was lost. Reload the page."))
              .catch((e) => setOver(e.message))
          }
        }
      })
    const again = setInterval(() => void findOffset().then((found) => (offset.current = found)).catch(() => {}), 120_000)
    const leave = () => void fetch(`/api/rooms/${code}`, { method: "DELETE", keepalive: true })
    window.addEventListener("pagehide", leave)
    return () => {
      stopped = true
      events?.close()
      clearInterval(again)
      window.removeEventListener("pagehide", leave)
      leave()
    }
  }, [code, joined, take])

  useEffect(() => {
    if (!joined || !mount.current) return
    // YouTube replaces the element it is given, which React must not own.
    const inner = document.createElement("div")
    mount.current.appendChild(inner)
    const made = new Player(inner, {
      ended: (item) => void act({ type: "ended", item }),
      blocked: setBlocked,
      error: (message) => setProblem(message),
    })
    player.current = made
    return () => {
      made.destroy()
      player.current = null
      mount.current?.replaceChildren()
    }
  }, [joined, act])

  const room = view?.room
  const song = room?.queue[room.at]
  const position = useCallback(() => (room ? positionAt(room, Date.now() + offset.current) : 0), [room])

  // What was wrong with the last song is not wrong with this one.
  useEffect(() => setProblem(""), [song?.item])

  useEffect(() => {
    player.current?.want(song && song.provider !== "SOUNDCLOUD" ? { item: song.item, videoId: song.id, playing: room!.playing, position } : null)
  }, [song, room, position])

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 500)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => player.current?.volume(volume), [volume, tick])

  const host = room?.hostId === me.id
  const may = host || room?.everyone
  const drift = player.current?.drift ?? null

  if (over) return <main className="narrow"><h1>Room {code}</h1><p>{over}</p><Link className="button" href="/">Start another</Link></main>
  if (!joined) {
    return (
      <main className="narrow">
        <h1>Room {code}</h1>
        <section className="card">
          <p>You are joining as {me.name}.</p>
          <button onClick={() => setJoined(true)}>Join and listen</button>
        </section>
      </main>
    )
  }

  return (
    <main className="room">
      <header className="row">
        <h1>Room <span className="code">{code}</span></h1>
        <button className="quiet" onClick={() => void navigator.clipboard.writeText(location.href)}>Copy the link</button>
        <Link className="button quiet" href="/">Leave</Link>
      </header>
      {problem && <p role="alert" className="error">{problem}</p>}
      {!live && view && <p role="status" className="muted">Reconnecting…</p>}
      <div className="columns">
        <section>
          <div className="stage" ref={mount} />
          {blocked && <button onClick={() => player.current?.unblock()}>Your browser is holding the sound: press to listen</button>}
          <h2>{song ? song.title : "Nothing is playing"}</h2>
          <p className="muted">{song ? `${song.artist} · added by ${song.by}` : "Add a song to start."}</p>
          {song?.provider === "SOUNDCLOUD" && <p role="status">This one is on SoundCloud, which this page does not play.</p>}
          {song && (
            <>
              <Seek position={position()} duration={song.durationMs} disabled={!may} seek={(positionMs) => void act({ type: "seek", positionMs })} />
              <p className="times"><span>{clock(position())}</span><span>{song.durationMs ? clock(song.durationMs) : ""}</span></p>
            </>
          )}
          <div className="row controls">
            <button className="quiet" disabled={!may || !room?.queue.length} onClick={() => void act({ type: "previous" })}>Previous</button>
            <button disabled={!may || !song} onClick={() => void act({ type: room!.playing ? "pause" : "play" })}>{room?.playing ? "Pause" : "Play"}</button>
            <button className="quiet" disabled={!may || !song} onClick={() => void act({ type: "next" })}>Next</button>
          </div>
          <label>Your volume <input type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} /></label>
          <p className="muted" data-drift={drift ?? ""}>
            {drift === null ? " " : Math.abs(drift) < 400 ? "In time with the room" : `${(Math.abs(drift) / 1000).toFixed(1)} s ${drift < 0 ? "behind" : "ahead"}, catching up`}
          </p>
        </section>
        <section>
          <Search add={(track, next) => act({ type: "add", track, next })} mayJumpAhead={!!may} />
          <h2>Queue</h2>
          <ol className="list">
            {room?.queue.map((q, i) => (
              <li key={q.item} className={i === room.at ? "on" : i < room.at ? "past" : ""}>
                <button className="song" disabled={!may} onClick={() => void act({ type: "jump", item: q.item })}>
                  {q.artwork && <img src={q.artwork} alt="" />}
                  <span><b>{q.title}</b><small>{q.artist} · {q.by}</small></span>
                </button>
                {may && <button className="quiet" aria-label={`Remove ${q.title}`} onClick={() => void act({ type: "remove", item: q.item })}>×</button>}
              </li>
            ))}
          </ol>
          <h2>Listening</h2>
          <ul className="people">
            {view?.members.map((m) => (
              <li key={m.id}>{m.avatar ? <img src={m.avatar} alt="" /> : <i>{m.name[0]}</i>}{m.name}{m.host && <small> host</small>}</li>
            ))}
          </ul>
          {host && (
            <label className="check">
              <input type="checkbox" checked={room!.everyone} onChange={(e) => void act({ type: "everyone", on: e.target.checked })} /> Everyone has the controls
            </label>
          )}
          {!host && room && <p className="muted">{room.everyone ? "Everyone has the controls." : "The host has the controls. You can still add songs."}</p>}
        </section>
      </div>
    </main>
  )
}

/** The room is told once the slider is let go, not at every place it passes. */
function Seek({ position, duration, disabled, seek }: { position: number; duration: number | null; disabled: boolean; seek: (ms: number) => void }) {
  const [held, setHeld] = useState<number | null>(null)
  const letGo = () => {
    if (held !== null) seek(held)
    setHeld(null)
  }
  return (
    <input
      type="range" aria-label="Position" min={0} max={duration ?? 1} step={1000} value={held ?? Math.min(position, duration ?? 0)} disabled={disabled || !duration}
      aria-valuetext={clock(held ?? position)} onChange={(e) => setHeld(Number(e.target.value))} onPointerUp={letGo} onKeyUp={letGo} onBlur={letGo}
    />
  )
}

function Search({ add, mayJumpAhead }: { add: (track: Track, next: boolean) => Promise<void>; mayJumpAhead: boolean }) {
  const [query, setQuery] = useState("")
  const [found, setFound] = useState<Track[]>([])
  const [state, setState] = useState("")
  const asked = useRef(0)

  const go = async (event: React.FormEvent) => {
    event.preventDefault()
    const mine = ++asked.current
    if (!query.trim()) return setFound([])
    setState("Searching…")
    try {
      const { said } = await call(`/api/search?q=${encodeURIComponent(query)}`)
      if (mine !== asked.current) return
      setFound(said.tracks)
      setState(said.tracks.length ? "" : "Nothing found")
    } catch (e: any) {
      if (mine === asked.current) setState(e.message)
    }
  }

  return (
    <>
      <form className="row" onSubmit={go} role="search">
        <input aria-label="Search for a song" placeholder="Search for a song" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button>Search</button>
      </form>
      {state && <p role="status" className="muted">{state}</p>}
      <ul className="list">
        {found.map((t) => (
          <li key={t.id}>
            <button className="song" onClick={() => void add(t, false)}>
              {t.artwork && <img src={t.artwork} alt="" />}
              <span><b>{t.title}</b><small>{t.artist}{t.durationMs ? ` · ${clock(t.durationMs)}` : ""}</small></span>
            </button>
            {mayJumpAhead && <button className="quiet" onClick={() => void add(t, true)}>Next</button>}
          </li>
        ))}
      </ul>
    </>
  )
}
