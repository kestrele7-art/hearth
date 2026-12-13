// Cloudflare Pages Function, served at /api/turn.
// Hands short-lived TURN credentials to people who are currently in a voice call.
// The long-term TURN secret stays on Cloudflare and never reaches the browser.

interface Env {
  VITE_SUPABASE_URL: string
  VITE_SUPABASE_PUBLISHABLE_KEY: string
  TURN_KEY_ID?: string
  TURN_KEY_API_TOKEN?: string
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

export async function onRequestPost({ request, env }: { request: Request; env: Env }) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return json({ error: 'TURN not set up' }, 404)

  const auth = request.headers.get('authorization') ?? ''
  if (!auth.startsWith('Bearer ')) return json({ error: 'Not logged in' }, 401)
  const supabaseHeaders = { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY, authorization: auth }

  // 1. Ask Supabase who this is (it checks the token's signature and expiry).
  const userRes = await fetch(`${env.VITE_SUPABASE_URL}/auth/v1/user`, { headers: supabaseHeaders })
  if (!userRes.ok) return json({ error: 'Not logged in' }, 401)
  const user = (await userRes.json()) as { id: string }

  // 2. Only people who are in a voice channel get credentials.
  const voiceRes = await fetch(
    `${env.VITE_SUPABASE_URL}/rest/v1/voice_participants?select=user_id&user_id=eq.${encodeURIComponent(user.id)}`,
    { headers: supabaseHeaders },
  )
  const rows = voiceRes.ok ? ((await voiceRes.json()) as unknown[]) : []
  if (rows.length === 0) return json({ error: 'Join a voice channel first' }, 403)

  const turnRes = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: { authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 14400 }),
    },
  )
  if (!turnRes.ok) return json({ error: 'TURN service error' }, 502)
  return json(await turnRes.json())
}
