/**
 * Standalone client-side notification sound player.
 *
 * Independent of any live/realtime channel, so it keeps working when the
 * websocket is reconnecting. Plays a custom audio file when provided, or a
 * built-in Web Audio chime (no external assets) as fallback.
 */

export interface SoundPlayerOptions {
  /** Custom audio URL (e.g. '/sounds/order.mp3' or media URL); omits to use built-in Web Audio chime. */
  src?: string
  /** Volume in [0, 1]. Defaults to 0.6. */
  volume?: number
  /** localStorage key for persisted mute flag. Defaults to 'nx-notify-muted'. */
  storageKey?: string
  /** Minimum ms between two plays. Defaults to 1500. */
  cooldownMs?: number
  /** Initial muted state when storage has no value. Defaults to false. */
  defaultMuted?: boolean
}

export interface NotifySoundPlayer {
  play: (overrideSrc?: string) => Promise<boolean>
  isMuted: () => boolean
  setMuted: (muted: boolean) => void
  toggleMuted: () => boolean
}

const DEFAULT_VOLUME = 0.6
const DEFAULT_STORAGE_KEY = 'nx-notify-muted'
const DEFAULT_COOLDOWN_MS = 1500

function normalizeVolume(value: number | undefined): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? (value as number) : DEFAULT_VOLUME))
}

function readMuted(storageKey: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === 'true') return true
    if (raw === 'false') return false
  } catch {
    // localStorage may be unavailable (private mode, non-browser runtime).
  }
  return fallback
}

function writeMuted(storageKey: string, muted: boolean): void {
  try {
    window.localStorage.setItem(storageKey, muted ? 'true' : 'false')
  } catch {
    // Ignore persistence failures; in-memory state stays authoritative.
  }
}

export function createNotifySound(opts: SoundPlayerOptions = {}): NotifySoundPlayer {
  const storageKey = opts.storageKey || DEFAULT_STORAGE_KEY
  const volume = normalizeVolume(opts.volume)
  const cooldownMs = Number.isFinite(opts.cooldownMs) ? (opts.cooldownMs as number) : DEFAULT_COOLDOWN_MS
  let muted = readMuted(storageKey, opts.defaultMuted ?? false)
  let lastPlayAt = 0
  let audioContext: AudioContext | null = null

  const playFile = async (url: string): Promise<boolean> => {
    try {
      const audio = new Audio(url)
      audio.volume = volume
      await audio.play()
      return true
    } catch {
      // Covers autoplay NotAllowedError and playback failures.
      return false
    }
  }

  const playBuiltin = async (): Promise<boolean> => {
    try {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return false
      if (!audioContext) audioContext = new Ctor()
      const ctx = audioContext
      if (ctx.state === 'suspended') await ctx.resume()
      if (ctx.state !== 'running') return false

      const now = ctx.currentTime
      const peak = volume * 0.25
      const tones = [
        { freq: 880, start: 0, duration: 0.09 },
        { freq: 1175, start: 0.1, duration: 0.1 },
      ]
      for (const tone of tones) {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(tone.freq, now + tone.start)
        gain.gain.setValueAtTime(0, now + tone.start)
        gain.gain.linearRampToValueAtTime(peak, now + tone.start + 0.02)
        gain.gain.linearRampToValueAtTime(0, now + tone.start + tone.duration)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + tone.start)
        osc.stop(now + tone.start + tone.duration)
      }
      return true
    } catch {
      return false
    }
  }

  const play = async (overrideSrc?: string): Promise<boolean> => {
    if (muted) return false
    const now = Date.now()
    if (cooldownMs > 0 && now - lastPlayAt < cooldownMs) return false
    lastPlayAt = now

    const src = overrideSrc ?? opts.src
    if (typeof src === 'string' && src.trim()) return playFile(src.trim())
    return playBuiltin()
  }

  const isMuted = (): boolean => muted

  const setMuted = (next: boolean): void => {
    muted = next
    writeMuted(storageKey, next)
  }

  const toggleMuted = (): boolean => {
    setMuted(!muted)
    return muted
  }

  return { play, isMuted, setMuted, toggleMuted }
}
