// Sends Web Push messages from a Cloudflare Worker using only the built-in Web Crypto API.
// (The popular "web-push" npm package needs Node and does not run here.)
//   * RFC 8291 / 8188: the message is encrypted so only the person's device can read it.
//   * RFC 8292 (VAPID): proves to Google / Apple / Mozilla that WE are allowed to send.

type Bytes = Uint8Array<ArrayBuffer>
const enc = new TextEncoder()

export const b64uToBytes = (s: string): Bytes => {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
export const bytesToB64u = (b: ArrayBuffer | Uint8Array): string => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b)
  let s = ''
  for (const x of u) s += String.fromCharCode(x)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const concat = (...parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

export interface Subscription { endpoint: string; p256dh: string; auth: string }
export interface Vapid { publicKey: string; privateKey: string; subject: string }

// Only the real push services are allowed, so nobody can aim this server at some other website.
const ALLOWED_HOSTS = ['.googleapis.com', '.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com']
export function endpointAllowed(endpoint: string): boolean {
  try {
    const u = new URL(endpoint)
    return u.protocol === 'https:' && ALLOWED_HOSTS.some((h) => u.hostname.endsWith(h))
  } catch {
    return false
  }
}

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8))
}

/** Encrypts `payload` for one device (aes128gcm). */
export async function encryptPayload(sub: Subscription, payload: Bytes): Promise<Bytes> {
  const uaPublic = b64uToBytes(sub.p256dh) // 65 bytes
  const authSecret = b64uToBytes(sub.auth) // 16 bytes
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const

  const mine = (await crypto.subtle.generateKey(ecdh, true, ['deriveBits'])) as CryptoKeyPair
  const myPublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey))
  const theirs = await crypto.subtle.importKey('raw', uaPublic, ecdh, false, [])
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256))

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const prk = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, myPublic), 32)
  const cek = await hkdf(salt, prk, enc.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, prk, enc.encode('Content-Encoding: nonce\0'), 12)

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  // 0x02 marks "this is the last (and only) block".
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(payload, new Uint8Array([2]))))

  const header = new Uint8Array(21 + myPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, 4096)
  header[20] = myPublic.length
  header.set(myPublic, 21)
  return concat(header, cipher)
}

async function vapidHeader(endpoint: string, v: Vapid): Promise<string> {
  const pub = b64uToBytes(v.publicKey)
  const key = await crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x: bytesToB64u(pub.slice(1, 33)), y: bytesToB64u(pub.slice(33, 65)), d: v.privateKey, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  const part = (o: object) => bytesToB64u(enc.encode(JSON.stringify(o)))
  const unsigned =
    part({ typ: 'JWT', alg: 'ES256' }) + '.' +
    part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: v.subject })
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned))
  return `vapid t=${unsigned}.${bytesToB64u(sig)}, k=${v.publicKey}`
}

/** Sends one notification. Returns the HTTP status from the push service (201 = accepted, 404/410 = device is gone). */
export async function sendPush(sub: Subscription, message: object, vapid: Vapid, fetchImpl: typeof fetch = fetch): Promise<{ status: number; text: string }> {
  const body = await encryptPayload(sub, enc.encode(JSON.stringify(message)))
  const res = await fetchImpl(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '3600',
      Urgency: 'high',
    },
    body,
  })
  return { status: res.status, text: res.status >= 300 ? await res.text().catch(() => '') : '' }
}

/** True when the public and private VAPID keys are a real pair (a mismatch makes Google/Apple reject every push with 403). */
export async function vapidKeysMatch(v: Vapid): Promise<boolean> {
  try {
    const pub = b64uToBytes(v.publicKey)
    if (pub.length !== 65 || pub[0] !== 4) return false
    const x = bytesToB64u(pub.slice(1, 33))
    const y = bytesToB64u(pub.slice(33, 65))
    const ec = { name: 'ECDSA', namedCurve: 'P-256' } as const
    const priv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d: v.privateKey, ext: true }, ec, false, ['sign'])
    const pubKey = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, ext: true }, ec, false, ['verify'])
    const data = enc.encode('vapid-self-check')
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, data)
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, sig, data)
  } catch {
    return false
  }
}
