import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { configError, supabase } from './lib/supabase'
import AuthScreen from './components/AuthScreen'
import Home from './components/Home'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (configError) return
    // Supabase keeps you logged in (stored in this browser) and refreshes the session.
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (configError) return <p className="mx-auto max-w-md p-8 text-center">{configError}</p>
  if (session === undefined) return <p className="p-8 text-center text-muted">Loading…</p>
  return session ? <Home key={session.user.id} userId={session.user.id} /> : <AuthScreen />
}
