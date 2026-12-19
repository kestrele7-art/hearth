import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

export const DAILY_SOUP = 20

/**
 * Soup credits. Claims the daily login bonus when the site opens (and re-checks every
 * 30 minutes in case you leave it open past midnight). The server decides whether
 * today's bonus was already given, so opening the site twice never pays twice.
 */
export function useWallet(userId: string) {
  const [credits, setCredits] = useState<number | null>(null)
  const [earned, setEarned] = useState(0)

  useEffect(() => {
    const claim = async () => {
      // Streaks, account age and other "opened the site" badges. Never matters if it fails.
      void supabase.rpc('badge_checkin', { tz: -new Date().getTimezoneOffset() }).then(() => {}, () => {})
      const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
      if (installed) void supabase.rpc('badge_event', { kind: 'installed' }).then(() => {}, () => {})
      const { data, error } = await supabase.rpc('claim_daily_soup')
      if (error) return console.warn('Soup credits:', error.message)
      const result = data as { claimed: boolean; amount: number; credits: number }
      setCredits(result.credits)
      if (result.claimed) setEarned(result.amount)
    }
    void claim()
    const timer = setInterval(() => void claim(), 30 * 60_000)
    return () => clearInterval(timer)
  }, [userId])

  // Hide the "you got credits" popup after a few seconds.
  useEffect(() => {
    if (!earned) return
    const timer = setTimeout(() => setEarned(0), 6000)
    return () => clearTimeout(timer)
  }, [earned])

  const dismiss = useCallback(() => setEarned(0), [])
  /** Re-reads your balance (e.g. when a friend gifts you credits). Never pays a second daily bonus. */
  const refresh = useCallback(async () => {
    const { data, error } = await supabase.rpc('claim_daily_soup')
    if (!error) setCredits((data as { credits: number }).credits)
  }, [])
  return { credits, earned, dismiss, setCredits, refresh }
}
