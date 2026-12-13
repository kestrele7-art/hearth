// Cloudflare WORKER entry point.
// Your site is a Worker (not a "Pages" project), and Workers ignore the /functions folder.
// This file hands /api/push and /api/turn to the same code in /functions, and serves
// everything else (your website) from the built files.
import * as push from '../functions/api/push'
import * as turn from '../functions/api/turn'

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
  [key: string]: unknown
}

const notAllowed = () => new Response('Method not allowed', { status: 405 })

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/api/push') {
      if (request.method === 'GET') return push.onRequestGet({ env: env as never })
      if (request.method === 'POST') return push.onRequestPost({ request, env: env as never })
      return notAllowed()
    }
    if (pathname === '/api/turn') {
      return request.method === 'POST' ? turn.onRequestPost({ request, env: env as never }) : notAllowed()
    }
    return env.ASSETS.fetch(request)
  },
}
