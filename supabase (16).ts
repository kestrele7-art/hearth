import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** A message to show instead of the app when settings are wrong. */
export const configError: string | null =
  !url || !key || url.includes('YOUR-PROJECT') || key.includes('REPLACE_ME')
    ? 'Supabase is not configured yet. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild.'
    : key.startsWith('sb_secret_') || isServiceRole(key)
      ? 'DANGER: a secret key was used. Replace it with the publishable key, and rotate the secret key in Supabase.'
      : null

function isServiceRole(k: string) {
  try {
    return JSON.parse(atob(k.split('.')[1])).role === 'service_role'
  } catch {
    return false
  }
}

export const supabase = createClient(
  configError ? 'http://localhost' : url!,
  configError ? 'not-configured' : key!,
)
