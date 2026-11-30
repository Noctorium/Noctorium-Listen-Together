/**
 * What a room is and what can be done to it, with no database and no clock of its own: every change is given the
 * server's time. Listeners are never told where the song is, only where it was and when, and work out the rest.
 */

export type Track = {
  provider: "YOUTUBE_MUSIC" | "YOUTUBE_VIDEO" | "SOUNDCLOUD"
  id: string
  title: string
  artist: string
  durationMs: number | null
  artwork: string | null
  url: string
}

/** `item` tells two of the same song apart. */
export type Queued = Track & { item: string; by: string }

export type Room = {
  hostId: number
  /** Whether everyone may play, pause, skip and change the queue, or the host alone. Anyone may add a song. */
  everyone: boolean
  queue: Queued[]
  /** Which of the queue is on; the queue's length when it has all been played. */
  at: number
  playing: boolean
  /** Where the song was at `since`, the server's time in milliseconds. */
  positionMs: number
  since: number
}

export type Action =
  | { type: "play" | "pause" | "next" | "previous" }
  | { type: "seek"; positionMs: number }
  | { type: "jump" | "remove" | "ended"; item: string }
  | { type: "add"; track: Track; next?: boolean; now?: boolean }
  | { type: "move"; item: string; to: number }
  | { type: "everyone"; on: boolean }

export class Refused extends Error {}

export const MOST_QUEUED = 300

/** A new song is started this far ahead, so everyone has it loaded by the time it is due. */
export const LEAD_MS = 900

export const newRoom = (hostId: number, now: number): Room => ({ hostId, everyone: true, queue: [], at: 0, playing: false, positionMs: 0, since: now })

/** Where the song is at `now`. */
export function positionAt(room: Pick<Room, "playing" | "positionMs" | "since">, now: number): number {
  return Math.max(0, room.playing ? room.positionMs + (now - room.since) : room.positionMs)
}

const start = (room: Room, at: number, now: number): Room => {
  const index = Math.max(0, Math.min(at, room.queue.length))
  return { ...room, at: index, playing: index < room.queue.length, positionMs: 0, since: now + LEAD_MS }
}

/** The room after `action` by `userId`. Throws Refused, worded for the listener. */
export function apply(room: Room, action: Action, user: { id: number; name: string }, now: number, newItem: () => string): Room {
  const host = user.id === room.hostId
  const may = host || room.everyone
  const song = room.queue[room.at]
  switch (action.type) {
    case "add": {
      if (room.queue.length >= MOST_QUEUED) throw new Refused("The queue is full")
      const added: Queued = { ...action.track, item: newItem(), by: user.name }
      const queue = [...room.queue]
      // Only whoever may change the queue may put a song ahead of the others'.
      const ahead = (action.next || action.now) && may && song
      if (ahead) queue.splice(room.at + 1, 0, added)
      else queue.push(added)
      const changed = { ...room, queue }
      if (ahead && action.now) return start(changed, room.at + 1, now)
      // Nothing was on: this is.
      return song ? changed : start(changed, queue.length - 1, now)
    }
    case "ended": {
      // Every listener's player says so; the first moves the room on and the rest name a song that is no longer on.
      if (!song || song.item !== action.item) return room
      // A listener without the controls is believed only near the song's end, or they could skip with it.
      const over = song.durationMs !== null && positionAt(room, now) >= song.durationMs - 8_000
      if (!may && !over) return room
      return start(room, room.at + 1, now)
    }
    case "everyone":
      if (!host) throw new Refused("Only the host can change who has the controls")
      return { ...room, everyone: action.on }
  }
  if (!may) throw new Refused("Only the host has the controls in this room")
  switch (action.type) {
    case "play":
      return !song || room.playing ? room : { ...room, playing: true, since: now }
    case "pause":
      return room.playing ? { ...room, playing: false, positionMs: positionAt(room, now), since: now } : room
    case "seek": {
      if (!song) return room
      const end = song.durationMs ?? Number.MAX_SAFE_INTEGER
      return { ...room, positionMs: Math.max(0, Math.min(action.positionMs, end)), since: now }
    }
    case "next":
      return start(room, room.at + 1, now)
    case "previous":
      // Well into a song, back to its start, as every player does.
      return start(room, positionAt(room, now) > 5_000 ? room.at : room.at - 1, now)
    case "jump": {
      const index = room.queue.findIndex((q) => q.item === action.item)
      return index < 0 ? room : start(room, index, now)
    }
    case "move": {
      const from = room.queue.findIndex((q) => q.item === action.item)
      if (from < 0) return room
      const queue = [...room.queue]
      const [moved] = queue.splice(from, 1)
      queue.splice(Math.max(0, Math.min(action.to, queue.length)), 0, moved)
      // What is on stays on, wherever it has gone; past the end of the queue, there is nothing to keep on.
      return { ...room, queue, at: song ? queue.indexOf(song) : room.at }
    }
    case "remove": {
      const index = room.queue.findIndex((q) => q.item === action.item)
      if (index < 0) return room
      const left = { ...room, queue: room.queue.filter((_, i) => i !== index) }
      if (index < room.at) return { ...left, at: room.at - 1 }
      return index === room.at ? start(left, room.at, now) : left
    }
  }
}

const text = (value: unknown, most: number) => (typeof value === "string" ? value.trim().slice(0, most) : "")

const HOSTS: Record<Track["provider"], RegExp> = {
  YOUTUBE_MUSIC: /^(music\.|www\.)?youtube\.com$/,
  YOUTUBE_VIDEO: /^(music\.|www\.)?youtube\.com$/,
  SOUNDCLOUD: /^soundcloud\.com$/,
}

function address(value: unknown): URL | null {
  try {
    const url = new URL(text(value, 1000))
    return url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/** A song as a listener sent it, kept only if every other listener's player can be handed it safely. */
export function cleanTrack(value: unknown): Track | null {
  if (typeof value !== "object" || value === null) return null
  const v = value as Record<string, unknown>
  const provider = v.provider as Track["provider"]
  if (typeof provider !== "string" || !Object.hasOwn(HOSTS, provider)) return null
  const url = address(v.url)
  if (!url || !HOSTS[provider].test(url.hostname)) return null
  const id = text(v.id, 200)
  // SoundCloud's is its number in some Noctoriums and its address in others.
  if (provider === "SOUNDCLOUD" ? !/^[\w:/.%@+~-]+$/.test(id) : !/^[\w-]{11}$/.test(id)) return null
  const title = text(v.title, 300)
  if (!title) return null
  const duration = typeof v.durationMs === "number" && v.durationMs > 0 && v.durationMs < 86_400_000 ? Math.round(v.durationMs) : null
  return { provider, id, title, artist: text(v.artist, 300), durationMs: duration, artwork: address(v.artwork)?.toString() ?? null, url: url.toString() }
}

/** An action as a listener sent it, or null for anything that is not one. */
export function cleanAction(value: unknown): Action | null {
  if (typeof value !== "object" || value === null) return null
  const v = value as Record<string, unknown>
  switch (v.type) {
    case "play":
    case "pause":
    case "next":
    case "previous":
      return { type: v.type }
    case "seek":
      return typeof v.positionMs === "number" && Number.isFinite(v.positionMs) ? { type: "seek", positionMs: Math.round(v.positionMs) } : null
    case "jump":
    case "remove":
    case "ended":
      return typeof v.item === "string" ? { type: v.type, item: v.item } : null
    case "add": {
      const track = cleanTrack(v.track)
      return track && { type: "add", track, next: v.next === true, now: v.now === true }
    }
    case "move":
      return typeof v.item === "string" && Number.isInteger(v.to) ? { type: "move", item: v.item, to: v.to as number } : null
    case "everyone":
      return typeof v.on === "boolean" ? { type: "everyone", on: v.on } : null
    default:
      return null
  }
}

/** No 0/O, 1/I/L: a code is read out loud. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

export const newCode = (random: (below: number) => number) => Array.from({ length: 6 }, () => ALPHABET[random(ALPHABET.length)]).join("")

export function cleanCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[^A-Z0-9]/g, "")
  return code.length === 6 && [...code].every((c) => ALPHABET.includes(c)) ? code : null
}
