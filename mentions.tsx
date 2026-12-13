import type { ReactNode } from 'react'
import type { Profile } from './types'

// "@name" where name is a username (3 to 20 letters, digits or _), not glued to a word before or after.
// The database uses the same rule (private.mentioned_in_server in migration-009).
const MENTION = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,20})(?![A-Za-z0-9_])/g

/** Turns message text into pieces, highlighting @names of people who are in this chat. */
export function renderMentions(
  text: string,
  people: Map<string, Profile>,
  myId: string,
  onProfile?: (userId: string) => void,
): { nodes: ReactNode[]; mentionsMe: boolean } {
  const nodes: ReactNode[] = []
  let mentionsMe = false
  let last = 0
  const re = new RegExp(MENTION.source, 'g')
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const user = people.get(m[2].toLowerCase())
    if (!user) continue
    const start = m.index + m[1].length
    const end = start + 1 + m[2].length
    const me = user.id === myId
    if (me) mentionsMe = true
    if (start > last) nodes.push(text.slice(last, start))
    nodes.push(
      <button
        key={start} type="button" title={`View ${user.username}'s profile`}
        className={`cursor-pointer rounded px-0.5 font-medium ${me ? 'bg-amber-400/25 text-amber-200 hover:bg-amber-400/40' : 'bg-accent/25 text-indigo-200 hover:bg-accent/50'}`}
        onClick={() => onProfile?.(user.id)}
      >
        {text.slice(start, end)}
      </button>,
    )
    last = end
  }
  if (last < text.length) nodes.push(text.slice(last))
  return { nodes, mentionsMe }
}

/** The "@partial" right before the caret, if any. */
export function mentionAtCaret(value: string, caret: number): { start: number; query: string } | null {
  const m = /(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{0,20})$/.exec(value.slice(0, caret))
  return m ? { start: caret - m[2].length - 1, query: m[2].toLowerCase() } : null
}
