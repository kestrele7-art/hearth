// Run once on your computer:   node scripts/make-push-keys.mjs
// Prints the 4 values to paste into Cloudflare (and 1 into Supabase). Nothing is saved to disk.
import { generateKeyPairSync, randomBytes } from 'node:crypto'

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
const jwk = privateKey.export({ format: 'jwk' })
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url')

console.log('Add these in Cloudflare > your Pages project > Settings > Variables and Secrets (Production):\n')
console.log(`VAPID_PUBLIC_KEY   = ${publicKey}`)
console.log(`VAPID_PRIVATE_KEY  = ${jwk.d}      (make this one a Secret)`)
console.log('VAPID_SUBJECT      = mailto:you@example.com   (your real email)')
console.log(`PUSH_SECRET        = ${randomBytes(32).toString('base64url')}      (make this one a Secret; also paste it into supabase/push-settings.sql)`)
