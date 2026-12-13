import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { CREATOR_CUT_PERCENT, check, errorText, formatTime } from '../lib/util'
import type { Visibility } from '../lib/types'

interface MyItem { id: string; kind: 'decoration' | 'effect' | 'frame'; name: string; price: number; visibility: Visibility; active: boolean; created_at: string }
interface Stat { item_id: string; sales: number; earned: number }
interface Sale { id: string; price: number; earned: number; created_at: string; item: { name: string } | null; buyer: { username: string } | null }

const KIND: Record<MyItem['kind'], string> = { decoration: '🖼️ Decoration', effect: '✨ Effect', frame: '🔲 Frame' }
const VIS: Record<Visibility, string> = { public: '🌍 Public', friends: '👥 Friends', private: '🔒 Private' }

/** "My items": what you made, how many sold, and what you earned. */
export default function MyItems({ userId, onCredits }: { userId: string; onCredits: (n: number) => void }) {
  const [items, setItems] = useState<MyItem[] | null>(null)
  const [stats, setStats] = useState<Map<string, Stat>>(new Map())
  const [sales, setSales] = useState<Sale[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const [mine, st, recent, wallet] = await Promise.all([
          supabase.from('shop_items').select('id, kind, name, price, visibility, active, created_at').eq('creator_id', userId).order('created_at', { ascending: false }),
          supabase.rpc('creator_stats'),
          supabase.from('item_sales').select('id, price, earned, created_at, item:shop_items(name), buyer:profiles!item_sales_buyer_id_fkey(username)').eq('creator_id', userId).order('created_at', { ascending: false }).limit(25),
          supabase.from('wallets').select('credits').eq('user_id', userId).maybeSingle(),
        ])
        const mineRows = check(mine) as unknown as MyItem[]
        const statRows = check(st) as unknown as Stat[]
        const saleRows = check(recent) as unknown as Sale[]
        if (!alive) return
        setItems(mineRows)
        setStats(new Map(statRows.map((s) => [s.item_id, { item_id: s.item_id, sales: Number(s.sales), earned: Number(s.earned) }])))
        setSales(saleRows)
        // Sales add to your balance while you are away, so refresh the number at the top.
        if (wallet.data) onCredits(wallet.data.credits as number)
        setError('')
      } catch (e) {
        if (alive) setError(errorText(e))
      }
    })()
    return () => {
      alive = false
    }
  }, [userId, onCredits])

  if (error) return <p role="alert" className="text-sm text-red-400">Could not load your items: {error}. Did you run migration-009 in Supabase?</p>
  if (!items) return <p className="text-sm text-muted">Loading…</p>

  const totalSales = [...stats.values()].reduce((n, s) => n + s.sales, 0)
  const totalEarned = [...stats.values()].reduce((n, s) => n + s.earned, 0)
  const live = items.filter((i) => i.active).length

  return (
    <div data-testid="my-items">
      <p className="mb-3 text-sm text-muted">
        You earn {CREATOR_CUT_PERCENT}% of the price every time someone buys one of your items. Your own items are free for you to use.
        Sales made before this feature existed are not counted.
      </p>
      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { label: 'Earned', value: `🍲 ${totalEarned.toLocaleString()}`, testid: 'total-earned' },
          { label: 'Sales', value: totalSales.toLocaleString(), testid: 'total-sales' },
          { label: 'In the shop', value: String(live), testid: 'live-items' },
        ].map((t) => (
          <div key={t.label} className="rounded-xl bg-side p-3">
            <div className="text-xs text-muted">{t.label}</div>
            <div data-testid={t.testid} className="text-lg font-semibold text-amber-300">{t.value}</div>
          </div>
        ))}
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">You haven't made anything yet. Open the Community Shop and press “Create an item”.</p>
      ) : (
        <div className="mb-6 overflow-x-auto rounded-xl bg-side">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted">
              <tr>
                <th className="p-3 font-medium">Item</th>
                <th className="p-3 font-medium">Price</th>
                <th className="p-3 font-medium">Sold</th>
                <th className="p-3 font-medium">Earned</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const s = stats.get(i.id)
                return (
                  <tr key={i.id} data-testid="my-item" className="border-t border-line">
                    <td className="p-3">
                      <div className="font-medium">{i.name}</div>
                      <div className="text-xs text-muted">
                        {KIND[i.kind]} · {VIS[i.visibility]}
                        {!i.active && <span className="text-amber-300"> · removed from shop</span>}
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap">🍲 {i.price}</td>
                    <td className="p-3">{s?.sales ?? 0}</td>
                    <td className="p-3 whitespace-nowrap text-amber-300">🍲 {(s?.earned ?? 0).toLocaleString()}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      <h4 className="heading mb-2">Recent sales</h4>
      {sales.length === 0 ? (
        <p className="text-sm text-muted">No sales yet.</p>
      ) : (
        <ul className="space-y-1.5">
          {sales.map((s) => (
            <li key={s.id} data-testid="sale" className="flex items-center justify-between gap-3 rounded-md bg-side px-3 py-2 text-sm">
              <span className="min-w-0 truncate"><b>{s.buyer?.username ?? 'Someone'}</b> bought {s.item?.name ?? 'an item'}</span>
              <span className="shrink-0 text-xs text-muted">{formatTime(s.created_at)} · <span className="text-amber-300">+🍲 {s.earned}</span></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
