// Cloudflare Pages Function, served at /api/push.
//   GET  -> the public VAPID key (the browser needs it to sign up for notifications)
//   POST -> called ONLY by your database when a message arrives; sends the notifications
// The private key and the shared secret live in Cloudflare's settings, never in the code.
import { endpointAllowed, sendPush, vapidKeysMatch, type Subscription } from '../_lib/webpush'

interface Env {
  VAPID_PUBLIC_KEY?: string
  VAPID_PRIVATE_KEY?: string
  VAPID_SUBJECT?: string
  PUSH_SECRET?: string
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Names of the required settings that the running Worker cannot see (empty or missing).
function missingVars(env: Env): string[] {
  const required = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'PUSH_SECRET'] as const
  return required.filter((k) => !env[k] || !String(env[k]).trim())
}

export async function onRequestGet({ env }: { env: Env }) {
  const missing = missingVars(env)
  if (missing.length) return json({ error: 'Push is not set up', missing }, 404)
  const keysMatch = await vapidKeysMatch({ publicKey: env.VAPID_PUBLIC_KEY!.trim(), privateKey: env.VAPID_PRIVATE_KEY!.trim(), subject: '' })
  if (!keysMatch) {
    return json({ error: 'VAPID_PUBLIC_KEY (wrangler.jsonc) and VAPID_PRIVATE_KEY (Cloudflare secret) are not a matching pair. Generate one pair with scripts/make-push-keys.mjs and use both.' }, 500)
  }
  return json({ publicKey: env.VAPID_PUBLIC_KEY!.trim() })
}

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  const missing = missingVars(env)
  if (missing.length) return json({ error: 'Push is not set up', missing }, 404)
  if (!sameSecret(request.headers.get('x-push-secret') ?? '', env.PUSH_SECRET!)) return json({ error: 'Not allowed' }, 401)

  let data: { subs?: Subscription[]; notification?: { title?: string; body?: string; url?: string; tag?: string } }
  try {
    data = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }
  const subs = (data.subs ?? []).slice(0, 200).filter((s) => s?.endpoint && s.p256dh && s.auth && endpointAllowed(s.endpoint))
  const n = data.notification ?? {}
  const message = {
    title: String(n.title ?? 'Cheeto muncher').slice(0, 100),
    body: String(n.body ?? '').slice(0, 200),
    url: typeof n.url === 'string' && n.url.startsWith('/') ? n.url : '/',
    tag: String(n.tag ?? 'message').slice(0, 64),
  }
  const vapid = { publicKey: env.VAPID_PUBLIC_KEY!.trim(), privateKey: env.VAPID_PRIVATE_KEY!.trim(), subject: env.VAPID_SUBJECT || 'mailto:admin@example.com' }

  const results = await Promise.allSettled(subs.map((s) => sendPush(s, message, vapid)))
  const statuses = results.map((r) => (r.status === 'fulfilled' ? r.value.status : 0))
  // Diagnostics: what each push service answered (shows up in Supabase net._http_response and the Worker logs).
  const detail = results.map((r, i) => ({
    host: new URL(subs[i].endpoint).hostname,
    status: statuses[i],
    reason: r.status === 'fulfilled' ? r.value.text.slice(0, 200) : String((r.reason as Error)?.message ?? r.reason).slice(0, 200),
  }))
  const keysMatch = await vapidKeysMatch(vapid)
  console.log('push results', JSON.stringify({ keysMatch, detail }))
  return json({ sent: statuses.filter((s) => s >= 200 && s < 300).length, total: subs.length, keysMatch, detail })
}
