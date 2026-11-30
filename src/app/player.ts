/*
 * YouTube's own embedded player, kept where the room is. A page may not fetch YouTube's audio; this is how YouTube
 * offers other sites to play it, and its terms ask that it be seen, so it is.
 */
import { correction, learnLag } from "@/lib/sync"

export type Wanted = { item: string; videoId: string; playing: boolean; position: () => number } | null

const ENDED = 0
const PLAYING = 1
const PAUSED = 2
const BUFFERING = 3

let api: Promise<any> | undefined

function loadApi(): Promise<any> {
  return (api ??= new Promise((resolve, reject) => {
    const w = window as any
    if (w.YT?.Player) return resolve(w.YT)
    w.onYouTubeIframeAPIReady = () => resolve(w.YT)
    const script = document.createElement("script")
    script.src = "https://www.youtube.com/iframe_api"
    script.onerror = () => {
      api = undefined
      reject(new Error("YouTube’s player could not be loaded. Is something blocking youtube.com?"))
    }
    document.head.appendChild(script)
  }))
}

export class Player {
  private player?: any
  private wanted: Wanted = null
  private loaded = ""
  private seekAt = 0
  private lag = 0
  /** The song YouTube would not play, not asked for again. */
  private refused = ""
  private measured = true
  private timer = 0
  private gone = false
  /** How far from the room this listener is, in milliseconds; null while it is not playing. */
  drift: number | null = null

  constructor(
    mount: HTMLElement,
    private on: { ended: (item: string) => void; blocked: (blocked: boolean) => void; error: (message: string) => void },
  ) {
    loadApi()
      .then((YT) => {
        if (this.gone) return
        const player = new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          width: "100%",
          height: "100%",
          playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => {
              this.player = player
              this.timer = window.setInterval(() => this.keep(), 250)
            },
            onStateChange: (e: { data: number }) => {
              if (e.data === ENDED && this.loaded && this.wanted?.item === this.loaded) this.on.ended(this.loaded)
              if (e.data === PLAYING) this.on.blocked(false)
            },
            onError: () => {
              this.refused = this.loaded
              this.on.blocked(false)
              this.on.error("YouTube does not let this one play here")
            },
          },
        })
      })
      .catch((e) => this.on.error(e.message))
  }

  want(wanted: Wanted) {
    this.wanted = wanted
    this.keep()
  }

  volume(percent: number) {
    this.player?.setVolume?.(percent)
  }

  /** From a press: a browser lets a page make sound only once somebody has touched it. */
  unblock() {
    this.player?.playVideo?.()
  }

  private keep() {
    const p = this.player
    const w = this.wanted
    if (!p) return
    const now = performance.now()
    if (!w) {
      if (this.loaded) p.stopVideo()
      this.loaded = ""
      this.drift = null
      return
    }
    const wanted = w.position()
    if (w.item !== this.loaded) {
      this.loaded = w.item
      this.seekAt = now
      this.measured = true
      const what = { videoId: w.videoId, startSeconds: wanted / 1000 }
      if (w.playing) p.loadVideoById(what)
      else p.cueVideoById(what)
      return
    }
    if (w.item === this.refused) return
    const state = p.getPlayerState()
    if (!w.playing) {
      this.drift = null
      if (state === PLAYING || state === BUFFERING) p.pauseVideo()
      return
    }
    if (state === ENDED) return
    if (state !== PLAYING && state !== BUFFERING) {
      // Told to play and still not, a while after: the browser is waiting for a press.
      if (now - this.seekAt > 4_000) this.on.blocked(true)
      if (state === PAUSED || now - this.seekAt > 1_500) p.playVideo()
      return
    }
    if (state !== PLAYING) return
    const actual = p.getCurrentTime() * 1000
    this.drift = Math.round(actual - wanted)
    if (!this.measured && now - this.seekAt > 1_200) {
      this.lag = learnLag(this.lag, wanted, actual)
      this.measured = true
    }
    const to = correction(wanted, actual, now - this.seekAt, this.lag)
    if (to === null) return
    this.seekAt = now
    this.measured = false
    p.seekTo(to / 1000, true)
  }

  destroy() {
    this.gone = true
    window.clearInterval(this.timer)
    this.player?.destroy?.()
  }
}
