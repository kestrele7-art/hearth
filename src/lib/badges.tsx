// Every badge: its name, how to get it, and its icon.
// To add one: add it here, then award it in SQL with private.award_badge(user_id, 'your_id').

export interface BadgeProgress { listen: number; alone: number; stream: number; messages: number; friends: number }

export interface BadgeDef {
  id: string
  name: string
  how: string
  /** For badges you work towards: how far along you are. */
  progress?: { of: keyof BadgeProgress; goal: number; per?: number; unit: string }
  icon: React.ReactNode
}

const INK = '#1e1f22' // details cut into the icons

export const BADGES: BadgeDef[] = [
  {
    id: 'dj', name: 'DJ', how: 'Listen for 1 hour in total with /music or /video.',
    progress: { of: 'listen', goal: 60, per: 60, unit: 'minutes' },
    icon: (
      <g fill="#f472b6">
        <path d="M3 14v-2a9 9 0 0 1 18 0v2h-2.6v-2a6.4 6.4 0 0 0-12.8 0v2z" />
        <rect x="3" y="13" width="5.5" height="8.5" rx="2.2" />
        <rect x="15.5" y="13" width="5.5" height="8.5" rx="2.2" />
      </g>
    ),
  },
  {
    id: 'chilling', name: 'Chilling', how: 'Sit alone in a voice channel for 3 hours in total.',
    progress: { of: 'alone', goal: 180, per: 60, unit: 'minutes' },
    icon: (
      <g stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
        <path d="M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" />
      </g>
    ),
  },
  {
    id: 'annoying', name: 'Annoying', how: 'Send someone 24 direct messages in a row without a reply.',
    icon: (
      <g>
        <path fill="#fb923c" d="M12 2C6.2 2 2 5.8 2 10.5c0 2.5 1.2 4.7 3.2 6.2L4 22l5.4-3.2c.8.2 1.7.2 2.6.2 5.8 0 10-3.8 10-8.500S17.800 2 12 2z" />
        <path fill={INK} d="M10.700 5.500h2.6l-.4 7h-1.800z" />
        <circle fill={INK} cx="12" cy="15.300" r="1.500" />
      </g>
    ),
  },
  {
    id: 'streamer', name: 'New Streamer', how: 'Share your screen for 30 minutes in total.',
    progress: { of: 'stream', goal: 30, per: 60, unit: 'minutes' },
    icon: (
      <g>
        <rect fill="#38bdf8" x="2" y="3" width="20" height="14.5" rx="2.500" />
        <path fill="#38bdf8" d="M10 17h4l1 3h2v1.800H7V20h2z" />
        <path fill={INK} d="M9.500 6.800l6.500 3.500-6.500 3.500z" />
      </g>
    ),
  },
  {
    id: 'shopper', name: 'Community Shopper', how: "Buy another person's item from the community shop.",
    icon: (
      <g>
        <path fill="none" stroke="#2dd4bf" strokeWidth="2" d="M8 9V6.500a4 4 0 0 1 8 0V9" />
        <path fill="#2dd4bf" d="M4 8h16l-1.2 13.2a1 1 0 0 1-1 .8H6.200a1 1 0 0 1-1-.8z" />
        <path fill={INK} d="M12 18.500l-3.200-3.100a2 2 0 0 1 3.200-2.300 2 2 0 0 1 3.200 2.300z" />
      </g>
    ),
  },
  {
    id: 'richest', name: 'Soup Tycoon', how: 'Have the most Soup credits on the site. You lose it if someone passes you.',
    icon: (
      <g fill="#fbbf24">
        <path d="M2 6l5.500 4L12 3l4.500 7L22 6l-2 12H4z" />
        <rect x="4" y="19.500" width="16" height="2.500" rx="1" />
      </g>
    ),
  },
  {
    id: 'poorest', name: 'Empty Bowl', how: 'Have the fewest Soup credits on the site. You lose it once you climb.',
    icon: (
      <g>
        <ellipse fill="#a8a29e" cx="12" cy="11" rx="10" ry="3.500" />
        <ellipse fill={INK} cx="12" cy="11" rx="7.500" ry="2" />
        <path fill="#a8a29e" d="M2 12c1 2.500 5 3.500 10 3.500s9-1 10-3.500c-.5 5.500-4.500 9.500-10 9.500S2.500 17.500 2 12z" />
        <path stroke="#a8a29e" strokeWidth="1.800" strokeLinecap="round" d="M15 3l-3 6" />
      </g>
    ),
  },
  {
    id: 'friends', name: 'Good Company', how: 'Have 2 or more friends.',
    progress: { of: 'friends', goal: 2, unit: 'friends' },
    icon: (
      <g fill="#4ade80">
        <circle cx="8.500" cy="7.500" r="4" />
        <path d="M1 21c0-4.500 3.200-7.500 7.500-7.500S16 16.500 16 21z" />
        <circle cx="17" cy="8.500" r="3" />
        <path d="M16.500 13.500c3.800 0 6.500 2.600 6.500 6.500h-5.200c-.2-2.4-1.200-4.500-2.900-5.900.5-.1 1-.1 1.6-.1z" />
      </g>
    ),
  },
  {
    id: 'msg_10', name: 'Chatter', how: 'Send 10 messages.',
    progress: { of: 'messages', goal: 10, unit: 'messages' },
    icon: (
      <g>
        <path fill="#a5b4fc" d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-6 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
        <g fill={INK}><circle cx="7.500" cy="10.500" r="1.500" /><circle cx="12" cy="10.500" r="1.500" /><circle cx="16.500" cy="10.500" r="1.500" /></g>
      </g>
    ),
  },
  {
    id: 'msg_100', name: 'Motormouth', how: 'Send 100 messages.',
    progress: { of: 'messages', goal: 100, unit: 'messages' },
    icon: (
      <g fill="#c084fc">
        <path d="M3 2h12a1.500 1.500 0 0 1 1.500 1.500V7H9a2.500 2.500 0 0 0-2.500 2.500V13L2.500 16v-3.200a1.500 1.500 0 0 1-1-1.300v-8A1.500 1.500 0 0 1 3 2z" />
        <path d="M10 9h11a1.500 1.500 0 0 1 1.500 1.500v7A1.500 1.500 0 0 1 21 19h-1v3.500L15.500 19H10a1.500 1.500 0 0 1-1.500-1.500v-7A1.500 1.500 0 0 1 10 9z" />
      </g>
    ),
  },
  {
    id: 'msg_1000', name: 'Legend of the Chat', how: 'Send 1,000 messages.',
    progress: { of: 'messages', goal: 1000, unit: 'messages' },
    icon: (
      <g>
        <path fill="#f87171" d="M12 1.500c1 4.5 8 6.5 8 13a8 8 0 0 1-16 0c0-3 1.500-5 3-6.500 0 2 1 3 2 3.500-.5-4 1-7.500 3-10z" />
        <path fill="#fde047" d="M13.500 10l-5 7h3l-1 4.500 5-7h-3z" />
      </g>
    ),
  },
]

export function BadgeIcon({ badge, size = 22 }: { badge: BadgeDef; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>{badge.icon}</svg>
}
