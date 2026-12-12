import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { USERNAME_RE, errorText } from '../lib/util'

export default function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const registering = mode === 'register'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setMessage('')
    if (registering && !USERNAME_RE.test(username)) return setMessage('Username: 3-20 letters, numbers or _')
    if (registering && password.length < 8) return setMessage('Password must be at least 8 characters.')
    setBusy(true)
    try {
      if (registering) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username, signup_code: code.trim() }, emailRedirectTo: window.location.origin },
        })
        if (error) {
          throw new Error(
            /database error|site code/i.test(error.message)
              ? 'Could not register. Check the site code, or try a different username.'
              : error.message,
          )
        }
        if (!data.session) setMessage('Check your email to confirm your account, then log in.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (err) {
      setMessage(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-rail p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl bg-main p-6 shadow-2xl">
        <div className="text-center">
          <img src="/favicon.svg" alt="" className="mx-auto mb-2 h-12 w-12" />
          <h1 className="text-2xl font-bold">Cheeto muncher</h1>
          <p className="text-sm text-muted">{registering ? 'Create your account' : 'Welcome back'}</p>
        </div>
        <label className="block">
          <span className="label">Email</span>
          <input className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {registering && (
          <label className="block">
            <span className="label">Username</span>
            <input className="input" required maxLength={20} autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
          </label>
        )}
        <label className="block">
          <span className="label">Password</span>
          <input className="input" type="password" required autoComplete={registering ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {registering && (
          <label className="block">
            <span className="label">Site code (ask the site owner)</span>
            <input className="input" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
        )}
        {message && <p role="alert" className="text-sm text-amber-300">{message}</p>}
        <button className="btn w-full" disabled={busy}>{busy ? 'Please wait…' : registering ? 'Register' : 'Log in'}</button>
        <button type="button" className="link w-full" onClick={() => { setMode(registering ? 'login' : 'register'); setMessage('') }}>
          {registering ? 'I already have an account' : 'Need an account? Register'}
        </button>
      </form>
    </div>
  )
}
