// The upbeat "new message" sound. It is made with the browser's built-in audio,
// so there is no sound file to download or host.
const KEY = 'cheeto-sound-on'
let ctx: AudioContext | null = null
let lastPlayed = 0

export const soundEnabled = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}
export const setSoundEnabled = (on: boolean) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* private browsing: the setting just won't be remembered */
  }
}

function audio(): AudioContext | null {
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as any).webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor() as AudioContext
  }
  return ctx
}

/** Browsers only allow sound after you have clicked or typed once. Call this once at startup. */
export function unlockAudioOnFirstTouch() {
  const unlock = () => {
    void audio()?.resume()
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  return () => {
    window.removeEventListener('pointerdown', unlock)
    window.removeEventListener('keydown', unlock)
  }
}

/** A bright, quick three-note "ba-da-ding!" going up. `force` is for the Test button. */
export function playMessageSound(force = false) {
  if (!force && !soundEnabled()) return
  const now = Date.now()
  if (now - lastPlayed < 700) return // a burst of messages = one ding, not ten
  const c = audio()
  if (!c || c.state === 'closed') return
  if (c.state === 'suspended') void c.resume()
  lastPlayed = now

  const t0 = c.currentTime + 0.01
  const notes = [659.25, 830.61, 987.77, 1318.51] // E5, G#5, B5, E6 (a happy E major)
  notes.forEach((freq, i) => {
    const t = t0 + i * 0.085
    const last = i === notes.length - 1
    for (const [type, mult, vol] of [['triangle', 1, 0.16], ['sine', 2, 0.05]] as const) {
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = type
      osc.frequency.value = freq * mult
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (last ? 0.45 : 0.16))
      osc.connect(gain).connect(c.destination)
      osc.start(t)
      osc.stop(t + (last ? 0.5 : 0.2))
    }
  })
}

/** Friend request received or accepted: two soft bell notes, so it sounds different from a message. */
export function playFriendSound() {
  if (!soundEnabled()) return
  const c = audio()
  if (!c || c.state === 'closed') return
  if (c.state === 'suspended') void c.resume()
  const t0 = c.currentTime + 0.01
  ;[880, 1174.66].forEach((freq, i) => {
    // A5, D6
    const t = t0 + i * 0.16
    const osc = c.createOscillator()
    const gain = c.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.5)
    osc.connect(gain).connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.55)
  })
}

/** Voice call sounds: "buh-DOOP" (going up) when someone joins, "doo-BUH" (going down) when someone leaves. */
export function playCallSound(kind: 'join' | 'leave') {
  const c = audio()
  if (!c || c.state === 'closed') return
  const play = () => {
    const t0 = c.currentTime + 0.05
    const notes = kind === 'join' ? [523.25, 880] : [783.99, 440]
    notes.forEach((freq, i) => {
      const t = t0 + i * 0.13
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = 'triangle'
      // A tiny upward slide into each note gives it the round "boop" shape.
      osc.frequency.setValueAtTime(freq * 0.85, t)
      osc.frequency.exponentialRampToValueAtTime(freq, t + 0.03)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.4, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (i ? 0.3 : 0.14))
      osc.connect(gain).connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.32)
    })
  }
  // Turning the mic on can pause the sound system (especially on phones), so wake it first.
  if (c.state === 'running') play()
  else c.resume().then(play, () => {})
}
