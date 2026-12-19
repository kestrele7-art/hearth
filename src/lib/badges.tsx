// Every badge: its name, how to get it, and its icon.
// To add one: add it here, then award it in SQL with private.award_badge(user_id, 'your_id').

export interface BadgeProgress {
  listen: number; alone: number; stream: number; messages: number; friends: number
  voice: number; jukebox: number; shop: number; mentions: number; streak: number; spotlight: number
  sold: number; made: number; spent: number; owned: number
  images: number; links: number; questions: number; wardrobe: number; avatars: number; night: number; movie: number
  peers: number; servers: number; published: number; freebies: number; patrons: number
  soloClaims: number; teamClaims: number; creepers: number; gifted: number
}

export type Group = 'Chat' | 'Social' | 'Voice' | 'Shop' | 'Quests' | 'Profile' | 'Habits' | 'Seasonal' | 'Weekly' | 'Secret'
export const GROUPS: Group[] = ['Chat', 'Social', 'Voice', 'Shop', 'Quests', 'Profile', 'Habits', 'Seasonal', 'Weekly', 'Secret']

export interface BadgeDef {
  id: string
  name: string
  how: string
  /** Heading it is listed under. */
  group: Group
  /** Secret badges show as ??? until you earn them. */
  secret?: boolean
  /** For badges you work towards: how far along you are. */
  progress?: { of: keyof BadgeProgress; goal: number; per?: number; unit: string }
  icon: React.ReactNode
}

import { MORE_BADGES } from './badges-more'

const INK = '#1e1f22' // details cut into the icons

/** Text drawn on an icon (numbers, letters). */
const T = ({ x = 12, y = 16, size = 10, fill = INK, children }: { x?: number; y?: number; size?: number; fill?: string; children: string }) => (
  <text x={x} y={y} fontSize={size} fontWeight={800} fontFamily="system-ui, sans-serif" textAnchor="middle" fill={fill}>{children}</text>
)
const Flame = ({ n }: { n: string }) => (
  <g>
    <path fill="#fb923c" d="M12 1.5c1 4.500 7.500 6.500 7.500 13a7.500 7.500 0 0 1-15 0c0-3 1.500-5 3-6.500 0 2 1 3 2 3.500-.5-4 1-7.500 2.500-10z" />
    <T y={18} size={n.length > 1 ? 8 : 10}>{n}</T>
  </g>
)
const Shield = ({ n }: { n: string }) => (
  <g>
    <path fill="#94a3b8" d="M12 1.500l9 3.500v6c0 5.500-3.800 9.500-9 11.500C6.800 20.500 3 16.500 3 11V5z" />
    <T y={14.500} size={n.length > 2 ? 7 : 9}>{n}</T>
  </g>
)

const BASE_BADGES: BadgeDef[] = [
  {
    id: 'dj', group: 'Voice', name: 'DJ', how: 'Listen for 1 hour in total with /music or /video.',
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
    id: 'chilling', group: 'Voice', name: 'Chilling', how: 'Sit alone in a voice channel for 3 hours in total.',
    progress: { of: 'alone', goal: 180, per: 60, unit: 'minutes' },
    icon: (
      <g stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7" />
        <path d="M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5" />
      </g>
    ),
  },
  {
    id: 'annoying', group: 'Social', name: 'Annoying', how: 'Send someone 24 direct messages in a row without a reply.',
    icon: (
      <g>
        <path fill="#fb923c" d="M12 2C6.2 2 2 5.8 2 10.5c0 2.5 1.2 4.7 3.2 6.2L4 22l5.4-3.2c.8.2 1.7.2 2.6.2 5.8 0 10-3.8 10-8.500S17.800 2 12 2z" />
        <path fill={INK} d="M10.700 5.500h2.6l-.4 7h-1.800z" />
        <circle fill={INK} cx="12" cy="15.300" r="1.500" />
      </g>
    ),
  },
  {
    id: 'streamer', group: 'Voice', name: 'New Streamer', how: 'Share your screen for 30 minutes in total.',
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
    id: 'shopper', group: 'Shop', name: 'Community Shopper', how: "Buy another person's item from the community shop.",
    icon: (
      <g>
        <path fill="none" stroke="#2dd4bf" strokeWidth="2" d="M8 9V6.500a4 4 0 0 1 8 0V9" />
        <path fill="#2dd4bf" d="M4 8h16l-1.2 13.2a1 1 0 0 1-1 .8H6.200a1 1 0 0 1-1-.8z" />
        <path fill={INK} d="M12 18.500l-3.200-3.100a2 2 0 0 1 3.200-2.300 2 2 0 0 1 3.200 2.300z" />
      </g>
    ),
  },
  {
    id: 'richest', group: 'Shop', name: 'Soup Tycoon', how: 'Have the most Soup credits on the site. You lose it if someone passes you.',
    icon: (
      <g fill="#fbbf24">
        <path d="M2 6l5.500 4L12 3l4.500 7L22 6l-2 12H4z" />
        <rect x="4" y="19.500" width="16" height="2.500" rx="1" />
      </g>
    ),
  },
  {
    id: 'poorest', group: 'Shop', name: 'Empty Bowl', how: 'Have the fewest Soup credits on the site. You lose it once you climb.',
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
    id: 'friends', group: 'Social', name: 'Good Company', how: 'Have 2 or more friends.',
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
    id: 'msg_10', group: 'Chat', name: 'Chatter', how: 'Send 10 messages.',
    progress: { of: 'messages', goal: 10, unit: 'messages' },
    icon: (
      <g>
        <path fill="#a5b4fc" d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-6 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
        <g fill={INK}><circle cx="7.500" cy="10.500" r="1.500" /><circle cx="12" cy="10.500" r="1.500" /><circle cx="16.500" cy="10.500" r="1.500" /></g>
      </g>
    ),
  },
  {
    id: 'msg_100', group: 'Chat', name: 'Motormouth', how: 'Send 100 messages.',
    progress: { of: 'messages', goal: 100, unit: 'messages' },
    icon: (
      <g fill="#c084fc">
        <path d="M3 2h12a1.500 1.500 0 0 1 1.500 1.500V7H9a2.500 2.500 0 0 0-2.500 2.500V13L2.500 16v-3.200a1.500 1.500 0 0 1-1-1.300v-8A1.500 1.500 0 0 1 3 2z" />
        <path d="M10 9h11a1.500 1.500 0 0 1 1.500 1.500v7A1.500 1.500 0 0 1 21 19h-1v3.500L15.500 19H10a1.500 1.500 0 0 1-1.500-1.500v-7A1.500 1.500 0 0 1 10 9z" />
      </g>
    ),
  },
  {
    id: 'msg_1000', group: 'Chat', name: 'Legend of the Chat', how: 'Send 1,000 messages.',
    progress: { of: 'messages', goal: 1000, unit: 'messages' },
    icon: (
      <g>
        <path fill="#f87171" d="M12 1.500c1 4.5 8 6.5 8 13a8 8 0 0 1-16 0c0-3 1.500-5 3-6.500 0 2 1 3 2 3.500-.5-4 1-7.500 3-10z" />
        <path fill="#fde047" d="M13.500 10l-5 7h3l-1 4.500 5-7h-3z" />
      </g>
    ),
  },

  // ---------- Social ----------
  { id: 'welcome_mat', group: 'Social', name: 'Welcome Mat', how: 'Have someone join a server you own.', icon: (<g fill="#a3e635"><path d="M12 2.500l9 8H3z" /><rect x="5" y="10" width="14" height="6" /><rect x="2" y="17.500" width="20" height="4.500" rx="1.500" /></g>) },
  { id: 'town_crier', group: 'Social', name: 'Town Crier', how: 'Have 5 different people join servers you own.', icon: (<g fill="#f59e0b"><path d="M3 9h4l9-5v16l-9-5H3z" /><rect x="5" y="15" width="3.500" height="6" rx="1" /><path d="M18.500 9.500a4 4 0 0 1 0 5" stroke="#f59e0b" strokeWidth="2" fill="none" strokeLinecap="round" /></g>) },
  { id: 'popular', group: 'Social', name: 'Popular', how: 'Have 10 or more friends.', progress: { of: 'friends', goal: 10, unit: 'friends' }, icon: (<path fill="#facc15" d="M12 2l2.900 6.300 6.800.7-5.100 4.600 1.500 6.700L12 16.800 5.900 20.300l1.500-6.700L2.300 9l6.800-.7z" />) },
  { id: 'wingman', group: 'Social', name: 'Wingman', how: 'Be the mutual friend of two people who then become friends with each other.', icon: (<g><circle cx="5.500" cy="12" r="3.500" fill="#f472b6" /><circle cx="18.500" cy="12" r="3.500" fill="#f472b6" /><circle cx="12" cy="12" r="4.500" fill="#fda4af" /><path fill={INK} d="M12 14.800l-2.400-2.300a1.400 1.400 0 0 1 2.400-1.600 1.400 1.400 0 0 1 2.400 1.600z" /></g>) },
  { id: 'ping_pong', group: 'Social', name: 'Ping Pong', how: 'Bounce 20 direct messages back and forth with someone, both of you replying.', icon: (<g><circle cx="9" cy="9.500" r="6.500" fill="#f87171" /><rect x="7.500" y="14" width="3" height="8" rx="1.500" fill="#d6a46c" /><circle cx="19" cy="18" r="2.800" fill="#f5f5f4" /></g>) },
  { id: 'mentioned', group: 'Social', name: 'Mentioned', how: 'Get @mentioned 25 times.', progress: { of: 'mentions', goal: 25, unit: 'mentions' }, icon: (<g><circle cx="12" cy="12" r="10" fill="#818cf8" /><T y={17.500} size={15}>@</T></g>) },
  { id: 'spotlight', group: 'Social', name: 'Spotlight', how: '@mention 10 different people.', progress: { of: 'spotlight', goal: 10, unit: 'people' }, icon: (<g><path fill="#fde68a" d="M9 3h6l5 15H4z" opacity=".9" /><ellipse cx="12" cy="19" rx="8" ry="2.500" fill="#fbbf24" /><rect x="8" y="2" width="8" height="3.500" rx="1" fill="#78716c" /></g>) },

  // ---------- Voice ----------
  { id: 'regular', group: 'Voice', name: 'Regular', how: 'Spend 10 hours in voice channels in total.', progress: { of: 'voice', goal: 600, per: 60, unit: 'minutes' }, icon: (<g><circle cx="12" cy="12" r="10" fill="#34d399" /><path d="M12 6v6l4 2.500" stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none" /></g>) },
  { id: 'marathon', group: 'Voice', name: 'Marathon', how: 'Stay in one call for 4 hours straight.', icon: (<g><path fill="#fbbf24" d="M5 2h14v3.500a7 7 0 0 1-3.500 6 7 7 0 0 1 3.500 6V22H5v-4.500a7 7 0 0 1 3.500-6A7 7 0 0 1 5 5.500z" /><path fill={INK} d="M8 5h8a5 5 0 0 1-4 4.500A5 5 0 0 1 8 5zM12 14.500a5 5 0 0 1 4 4.500H8a5 5 0 0 1 4-4.500z" /></g>) },
  { id: 'open_mic', group: 'Voice', name: 'Open Mic', how: 'Be in a call with 5 or more people at once.', icon: (<g><rect x="8.500" y="2" width="7" height="12" rx="3.500" fill="#f472b6" /><path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" stroke="#f472b6" strokeWidth="2" strokeLinecap="round" fill="none" /></g>) },
  { id: 'headliner', group: 'Voice', name: 'Headliner', how: 'Share your screen while 3 or more other people are in the call.', icon: (<g><rect x="2" y="3" width="20" height="14.500" rx="2.500" fill="#fb7185" /><path fill="#fde047" d="M12 6l1.500 3.200 3.500.4-2.600 2.400.7 3.500L12 13.700 8.900 15.500l.7-3.500L7 9.600l3.500-.4z" /><path fill="#fb7185" d="M10 17.500h4l1 3h2V22H7v-1.500h2z" /></g>) },
  { id: 'jukebox_hero', group: 'Voice', name: 'Jukebox Hero', how: 'Play 25 songs or videos with /music or /video.', progress: { of: 'jukebox', goal: 25, unit: 'plays' }, icon: (<g fill="#a78bfa"><path d="M9 3l12-2v15.500a3.500 3.500 0 1 1-2-3.100V5.500L11 7v12a3.500 3.500 0 1 1-2-3.100z" /></g>) },

  // ---------- Shop ----------
  { id: 'designer', group: 'Shop', name: 'Designer', how: 'Publish your first community shop item.', icon: (<g><path fill="#fb923c" d="M12 2a10 10 0 1 0 0 20c1.800 0 2.500-1.300 1.800-2.600-.8-1.500.2-3.100 1.900-3.100H18a4 4 0 0 0 4-4C22 6.300 17.500 2 12 2z" /><g fill={INK}><circle cx="7.500" cy="11" r="1.600" /><circle cx="11" cy="7" r="1.600" /><circle cx="16" cy="8" r="1.600" /></g></g>) },
  { id: 'best_seller', group: 'Shop', name: 'Best Seller', how: 'Sell 10 copies of your items.', progress: { of: 'sold', goal: 10, unit: 'sales' }, icon: (<g><path fill="#2dd4bf" d="M2 12.500V4a2 2 0 0 1 2-2h8.500l9.500 9.500a2 2 0 0 1 0 2.800l-7.200 7.200a2 2 0 0 1-2.800 0z" /><circle cx="7.500" cy="7.500" r="1.800" fill={INK} /></g>) },
  { id: 'famous_chef', group: 'Shop', name: 'Famous Chef', how: 'Earn 500 Soup from selling your items.', progress: { of: 'made', goal: 500, unit: 'Soup' }, icon: (<g fill="#f5f5f4"><circle cx="7" cy="9" r="4.500" /><circle cx="12" cy="6.500" r="5" /><circle cx="17" cy="9" r="4.500" /><rect x="6" y="10" width="12" height="9" /><rect x="6" y="19" width="12" height="3" rx="1" fill="#cbd5e1" /></g>) },
  { id: 'window_shopper', group: 'Shop', name: 'Window Shopper', how: 'Visit the shop 20 times.', progress: { of: 'shop', goal: 20, unit: 'visits' }, icon: (<g><rect x="3" y="4" width="18" height="16" rx="2" fill="#38bdf8" /><path d="M12 4v16M3 12h18" stroke={INK} strokeWidth="1.800" /><path d="M5.500 7l3 2.500" stroke="#e0f2fe" strokeWidth="1.500" strokeLinecap="round" /></g>) },
  { id: 'spendthrift', group: 'Shop', name: 'Spendthrift', how: 'Spend 1,000 Soup in total.', progress: { of: 'spent', goal: 1000, unit: 'Soup' }, icon: (<g><circle cx="12" cy="12" r="10" fill="#f59e0b" /><circle cx="12" cy="12" r="7.500" fill="none" stroke="#fde68a" strokeWidth="1.500" /><T y={16.500} size={12} fill="#78350f">$</T></g>) },
  { id: 'hoarder', group: 'Shop', name: 'Hoarder', how: 'Hold 1,000 Soup at once.', icon: (<g fill="#fbbf24"><ellipse cx="12" cy="18" rx="8" ry="3.500" /><path d="M4 12.500v5.500a8 3.500 0 0 0 16 0v-5.500a8 3.500 0 0 1-16 0z" fill="#f59e0b" /><ellipse cx="12" cy="12" rx="8" ry="3.500" /><ellipse cx="12" cy="6.500" rx="8" ry="3.500" fill="#fde047" /></g>) },
  { id: 'fashionista', group: 'Shop', name: 'Fashionista', how: 'Own 10 shop items.', progress: { of: 'owned', goal: 10, unit: 'items' }, icon: (<g><path fill="#f472b6" d="M8 2l4 2.500L16 2l6 4-2.500 4.500L17 9.500V21H7V9.500l-2.500 1L2 6z" /><path d="M10 2c.5 2 3.500 2 4 0" stroke={INK} strokeWidth="1.400" fill="none" /></g>) },
  { id: 'outfit', group: 'Shop', name: 'Outfit of the Day', how: 'Wear a decoration, a frame and an effect at the same time.', icon: (<g fill="#c084fc"><path d="M9 2l1.800 5.200L16 9l-5.200 1.800L9 16l-1.800-5.200L2 9l5.200-1.800z" /><path d="M18 11l1.200 3.300 3.300 1.200-3.300 1.200L18 20l-1.200-3.300-3.300-1.200 3.300-1.200z" fill="#f0abfc" /></g>) },

  // ---------- Profile ----------
  { id: 'face_reveal', group: 'Profile', name: 'Face Reveal', how: 'Set a profile picture.', icon: (<g><circle cx="12" cy="12" r="10" fill="#fcd34d" /><circle cx="8.500" cy="10" r="1.500" fill={INK} /><circle cx="15.500" cy="10" r="1.500" fill={INK} /><path d="M7.500 14.500a5 5 0 0 0 9 0" stroke={INK} strokeWidth="1.800" strokeLinecap="round" fill="none" /></g>) },
  { id: 'storyteller', group: 'Profile', name: 'Storyteller', how: 'Write a bio.', icon: (<g><path fill="#60a5fa" d="M3 4a2 2 0 0 1 2-2h14v17H6a1 1 0 0 0 0 2h13v1H6a3 3 0 0 1-3-3z" /><path d="M8 7h8M8 10.500h6" stroke={INK} strokeWidth="1.500" strokeLinecap="round" /></g>) },
  { id: 'dressed_up', group: 'Profile', name: 'Dressed Up', how: 'Show 5 badges on your profile.', icon: (<g fill="#fb7185"><path d="M2 7l8 5-8 5z" /><path d="M22 7l-8 5 8 5z" /><rect x="9" y="9" width="6" height="6" rx="1.500" fill="#e11d48" /></g>) },

  // ---------- Habits ----------
  { id: 'streak_3', group: 'Habits', name: 'On a Roll', how: 'Open the site 3 days in a row.', progress: { of: 'streak', goal: 3, unit: 'days' }, icon: <Flame n="3" /> },
  { id: 'streak_7', group: 'Habits', name: 'Week Streak', how: 'Open the site 7 days in a row.', progress: { of: 'streak', goal: 7, unit: 'days' }, icon: <Flame n="7" /> },
  { id: 'streak_30', group: 'Habits', name: 'Unstoppable', how: 'Open the site 30 days in a row.', progress: { of: 'streak', goal: 30, unit: 'days' }, icon: <Flame n="30" /> },
  { id: 'night_owl', group: 'Habits', name: 'Night Owl', how: 'Send a message between 2 and 5 AM (your time).', icon: (<path fill="#a5b4fc" d="M20 14.500A8.500 8.500 0 0 1 9.500 4 9 9 0 1 0 20 14.500z" />) },
  { id: 'early_bird', group: 'Habits', name: 'Early Bird', how: 'Send a message between 5 and 7 AM (your time).', icon: (<g><circle cx="12" cy="14" r="5" fill="#fbbf24" /><path d="M12 2v4M3 8l2.800 2.800M21 8l-2.800 2.800M1 17h22" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" /></g>) },
  { id: 'veteran_30', group: 'Habits', name: 'Settled In', how: 'Have an account that is 30 days old.', icon: <Shield n="30" /> },
  { id: 'veteran_100', group: 'Habits', name: 'Veteran', how: 'Have an account that is 100 days old.', icon: <Shield n="100" /> },
  { id: 'veteran_365', group: 'Habits', name: 'Elder', how: 'Have an account that is a year old.', icon: <Shield n="365" /> },
  { id: 'notify_me', group: 'Habits', name: 'Notify Me', how: 'Turn on push notifications.', icon: (<g><path fill="#38bdf8" d="M12 2a6.500 6.500 0 0 0-6.500 6.500V13L3 17h18l-2.500-4V8.500A6.500 6.500 0 0 0 12 2z" /><path fill="#38bdf8" d="M9.500 19a2.500 2.500 0 0 0 5 0z" /><circle cx="18" cy="5" r="3.500" fill="#ef4444" /></g>) },
  { id: 'mod_mode', group: 'Habits', name: 'Mod Mode', how: 'Mute a server, then turn it back on.', icon: (<g><path fill="#94a3b8" d="M3 9h4l6-5v16l-6-5H3z" /><path d="M16 9l5 6M21 9l-5 6" stroke="#f87171" strokeWidth="2" strokeLinecap="round" /></g>) },
  { id: 'last_standing', group: 'Habits', name: 'Last One Standing', how: 'Be the only person online on the whole site.', icon: (<g fill="#f5f5f4"><circle cx="12" cy="7" r="4.500" /><path d="M4 22c0-5 3.500-8 8-8s8 3 8 8z" /><path d="M20 2l.8 1.700 1.700.8-1.700.8L20 7l-.8-1.700-1.700-.8 1.700-.8z" fill="#fde047" /></g>) },

  // ---------- Weekly (live: you lose them when someone passes you) ----------
  { id: 'chatterbox_week', group: 'Weekly', name: 'Chatterbox of the Week', how: 'Send the most messages in the last 7 days (at least 10). You lose it if someone passes you.', icon: (<g><path fill="#fbbf24" d="M6 2h12v6a6 6 0 0 1-12 0z" /><path d="M6 4H2.500v2.500A3.500 3.500 0 0 0 6 10M18 4h3.500v2.500A3.500 3.500 0 0 1 18 10" stroke="#fbbf24" strokeWidth="1.800" fill="none" /><rect x="10.500" y="14" width="3" height="4" fill="#fbbf24" /><rect x="7" y="18" width="10" height="3.500" rx="1" fill="#f59e0b" /></g>) },
  { id: 'voice_royalty', group: 'Weekly', name: 'Voice Royalty', how: 'Spend the most time in voice in the last 7 days (at least 1 hour). You lose it if someone passes you.', icon: (<g><path fill="#c084fc" d="M2 7l5 4 5-8 5 8 5-4-2 12H4z" /><rect x="4" y="20" width="16" height="2.500" rx="1" fill="#a855f7" /><circle cx="12" cy="13" r="1.800" fill="#fde047" /></g>) },

  // ---------- Secret ----------
  { id: 'talking_to_myself', group: 'Secret', secret: true, name: 'Talking to Myself', how: 'Send a message in a server where you are the only member.', icon: (<g><path fill="#94a3b8" d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-6 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><T y={14.500} size={11}>...</T></g>) },
  { id: 'echo', group: 'Secret', secret: true, name: 'Echo', how: 'Send the exact same message 5 times in a row.', icon: (<g fill="none" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="2" fill="#67e8f9" /><path d="M7.500 7.500a6 6 0 0 0 0 9M16.500 7.500a6 6 0 0 1 0 9M4.500 4.500a10 10 0 0 0 0 15M19.500 4.500a10 10 0 0 1 0 15" /></g>) },
  { id: 'wall_of_text', group: 'Secret', secret: true, name: 'Wall of Text', how: 'Send a single message over 1,500 characters.', icon: (<g><rect x="3" y="2" width="18" height="20" rx="2" fill="#a8a29e" /><path d="M6.500 6h11M6.500 9h11M6.500 12h11M6.500 15h11M6.500 18h7" stroke={INK} strokeWidth="1.400" strokeLinecap="round" /></g>) },
  { id: 'one_letter', group: 'Secret', secret: true, name: 'k.', how: 'Send a message that is just "k".', icon: (<g><rect x="2" y="2" width="20" height="20" rx="5" fill="#fb923c" /><T y={18} size={18}>k</T></g>) },
  { id: 'ghost', group: 'Secret', secret: true, name: 'Ghost', how: 'Go Invisible, then send a message anyway.', icon: (<g><path fill="#e2e8f0" d="M12 2a8 8 0 0 0-8 8v12l2.700-2.200L9.300 22 12 19.800 14.700 22l2.600-2.200L20 22V10a8 8 0 0 0-8-8z" /><circle cx="9" cy="10.500" r="1.600" fill={INK} /><circle cx="15" cy="10.500" r="1.600" fill={INK} /></g>) },
  { id: 'insomnia', group: 'Secret', secret: true, name: 'Insomnia', how: 'Sit alone in a voice channel at 4 AM (your time).', icon: (<g><path fill="#818cf8" d="M17 14.500A7 7 0 0 1 8 4a7.500 7.500 0 1 0 9 10.500z" /><T x={18} y={9} size={8} fill="#c7d2fe">Z</T><T x={14} y={5} size={6} fill="#c7d2fe">z</T></g>) },
  { id: 'bottomless_bowl', group: 'Secret', secret: true, name: 'Bottomless Bowl', how: 'Spend your Soup down to exactly 0.', icon: (<g><path fill="#fbbf24" d="M2 10h20c0 6-4 10-10 10S2 16 2 10z" /><T y={17} size={9}>0</T></g>) },
  { id: 'lucky_7s', group: 'Secret', secret: true, name: 'Lucky 7s', how: 'Have exactly 777 Soup.', icon: (<g><rect x="2" y="5" width="20" height="14" rx="3" fill="#ef4444" /><T y={16} size={10} fill="#fde047">777</T></g>) },
  { id: 'nice', group: 'Secret', secret: true, name: 'Nice', how: 'Have exactly 69 or 420 Soup.', icon: (<g><circle cx="12" cy="12" r="10" fill="#4ade80" /><T y={16} size={10}>69</T></g>) },
  { id: 'buyers_remorse', group: 'Secret', secret: true, name: "Buyer's Remorse", how: 'Buy an item, then take it off within a minute.', icon: (<g><path fill="#f87171" d="M12 21s-9-5.700-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.300-9 12-9 12z" /><path d="M12 6l-2 5 3 2-2 6" stroke={INK} strokeWidth="1.600" fill="none" strokeLinejoin="round" /></g>) },
  { id: 'self_promo', group: 'Secret', secret: true, name: 'Self Promo', how: 'Get your own item from the community shop.', icon: (<g><rect x="2" y="4" width="20" height="13" rx="3" fill="#2dd4bf" /><path fill="#2dd4bf" d="M6 17h4l-3 5z" /><T y={14} size={9}>ME</T></g>) },
  { id: 'left_on_read', group: 'Secret', secret: true, name: 'Left on Read', how: 'Send a DM and get no reply for 7 days.', icon: (<g fill="none" stroke="#38bdf8" strokeWidth="2.400" strokeLinecap="round" strokeLinejoin="round"><path d="M2 13l5 5L17 7M9 17.500l1.500 1L22 7" /></g>) },
  { id: 'reply_guy', group: 'Secret', secret: true, name: 'Reply Guy', how: 'Post 6 messages in a row in a server chat while nobody else says a word.', icon: (<g><path d="M10 4L3 10.500 10 17v-4c5 0 8 1.500 10 6 0-6-3-10-10-10z" fill="#a3e635" /></g>) },
  { id: 'double_ping', group: 'Secret', secret: true, name: 'Double Ping', how: '@mention yourself.', icon: (<g><circle cx="12" cy="12" r="10" fill="#fbbf24" /><T y={17} size={14}>@@</T></g>) },
  { id: 'ghost_town', group: 'Secret', secret: true, name: 'Ghost Town', how: 'Stay alone in a call for 30 minutes after everyone else has left.', icon: (<g fill="#84cc16"><rect x="9.500" y="3" width="5" height="19" rx="2.500" /><path d="M9.500 11H7a2 2 0 0 1-2-2V7h2v2h2.500zM14.500 14H17a2 2 0 0 0 2-2V9h-2v3h-2.500z" /></g>) },
  { id: 'birthday', group: 'Secret', secret: true, name: 'Birthday', how: 'Open the site on the anniversary of the day you joined.', icon: (<g><rect x="3" y="11" width="18" height="10" rx="2" fill="#f9a8d4" /><path d="M3 15c3 2 6-2 9 0s6-2 9 0" stroke="#fff" strokeWidth="1.500" fill="none" /><rect x="11" y="5" width="2" height="6" fill="#e2e8f0" /><path d="M12 1.500c1.300 1.500 1.300 2.800 0 3.500-1.300-.7-1.300-2 0-3.500z" fill="#fbbf24" /></g>) },
  { id: 'holiday_spirit', group: 'Secret', secret: true, name: 'Holiday Spirit', how: 'Open the site on Dec 25, Jan 1 or Oct 31.', icon: (<g><rect x="3" y="9" width="18" height="12" rx="1.500" fill="#ef4444" /><rect x="2" y="6" width="20" height="4.500" rx="1.500" fill="#f87171" /><rect x="10.500" y="6" width="3" height="15" fill="#fde047" /><path d="M12 6c-4-5-8 0-3 0zM12 6c4-5 8 0 3 0z" fill="#fde047" /></g>) },
  { id: 'day_one', group: 'Secret', secret: true, name: 'Day One', how: 'Be one of the first 10 accounts on the site.', icon: (<g><circle cx="12" cy="12" r="10" fill="#fbbf24" /><T y={17} size={14}>#1</T></g>) },
  { id: 'full_house', group: 'Secret', secret: true, name: 'Full House', how: 'Earn a milestone badge in all five of: messages, friends, login streak, voice hours and account age.', icon: (<g><rect x="2" y="5" width="11" height="15" rx="2" fill="#f5f5f4" transform="rotate(-12 7 12)" /><rect x="10" y="4" width="11" height="15" rx="2" fill="#fca5a5" transform="rotate(10 15 11)" /><T x={16} y={14} size={9} fill="#7f1d1d">A</T></g>) },
  { id: 'completionist', group: 'Secret', secret: true, name: 'Completionist', how: 'Earn every badge that is not secret, seasonal or live.', icon: (<g><circle cx="12" cy="12" r="10" fill="#fbbf24" /><path d="M6.500 12.500l3.500 3.500 7.500-8" stroke={INK} strokeWidth="2.800" strokeLinecap="round" strokeLinejoin="round" fill="none" /></g>) },
  { id: 'secret_collector', group: 'Secret', secret: true, name: 'Secret Collector', how: 'Earn 3 other secret badges.', icon: (<g fill="#fde047"><circle cx="7.500" cy="8" r="5" /><circle cx="7.500" cy="8" r="2" fill={INK} /><rect x="11" y="7" width="11" height="2.600" rx="1" /><rect x="17" y="9" width="2.600" height="4" /><rect x="13" y="9" width="2.600" height="3" /></g>) },
  { id: 'badge_hunter', group: 'Secret', secret: true, name: 'Badge Hunter', how: 'Open your badge list 50 times.', icon: (<g><circle cx="10" cy="10" r="7" fill="none" stroke="#a78bfa" strokeWidth="2.500" /><path d="M15.500 15.500L21 21" stroke="#a78bfa" strokeWidth="3" strokeLinecap="round" /><T x={10} y={13} size={9} fill="#a78bfa">?</T></g>) },
]

/** Every badge, in the order they are listed. */
export const BADGES: BadgeDef[] = [...BASE_BADGES, ...MORE_BADGES]

export function BadgeIcon({ badge, size = 22 }: { badge: BadgeDef; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>{badge.icon}</svg>
}
