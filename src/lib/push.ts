import { supabase } from './supabase'

// Push notifications: a message arrives while the site is closed and your phone/computer shows a banner.
export type PushState =
  | 'unsupported' // this browser can't do it
  | 'ios-install' // iPhone/iPad: must be added to the Home Screen first
  | 'denied' // you said "Block" in the browser
  | 'off' // available, not turned on on this device
  | 'on'

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

export async function pushState(): Promise<PushState> {
  if (isIos() && !isInstalled()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off'
}

const keyBytes = (b64u: string) => {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}

async function save(sub: PushSubscription) {
  const json = sub.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_ua: navigator.userAgent,
  })
  if (error) throw new Error(error.message)
}

/** Must be called from a click (browsers refuse to ask for permission otherwise). */
export async function enablePush() {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('Notifications were not allowed. You can change this in your browser settings for this site.')

  const res = await fetch('/api/push')
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string; missing?: string[] }
    throw new Error(err.error ? err.error + (err.missing?.length ? ` Missing: ${err.missing.join(', ')}.` : '') : 'Push is not set up on the server yet. See the README (Push notifications).')
  }
  const { publicKey } = (await res.json()) as { publicKey: string }

  const reg = await navigator.serviceWorker.ready
  await (await reg.pushManager.getSubscription())?.unsubscribe() // start fresh (the key may have changed)
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  await save(sub)
}

export async function disablePush() {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await supabase.rpc('remove_push_subscription', { p_endpoint: sub.endpoint })
  await sub.unsubscribe()
}

/** On every start: if this device is subscribed, tell the database it belongs to whoever is logged in now. */
export async function syncPush() {
  try {
    if ((await pushState()) !== 'on') return
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
    if (sub) await save(sub)
  } catch {
    /* not important; it will try again next time */
  }
}

export async function sendTestPush(): Promise<string> {
  const { data, error } = await supabase.rpc('send_test_push')
  if (error) throw new Error(error.message)
  return data as string
}
