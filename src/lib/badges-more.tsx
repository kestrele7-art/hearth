// The badges added in update 17 (migration-016). Same rules as badges.tsx:
// to add one, add it here and award it in SQL with private.award_badge(user_id, 'your_id').
import type { BadgeDef } from './badges'

const INK = '#1e1f22'

const T = ({ x = 12, y = 16, size = 10, fill = INK, children }: { x?: number; y?: number; size?: number; fill?: string; children: string }) => (
  <text x={x} y={y} fontSize={size} fontWeight={800} fontFamily="system-ui, sans-serif" textAnchor="middle" fill={fill}>{children}</text>
)
const Disc = ({ c, t, s = 10, fill = INK, y }: { c: string; t: string; s?: number; fill?: string; y?: number }) => (
  <g><circle cx="12" cy="12" r="10" fill={c} /><T y={y ?? 12 + s * 0.36} size={s} fill={fill}>{t}</T></g>
)
const Tile = ({ c, t, s = 10, fill = INK }: { c: string; t: string; s?: number; fill?: string }) => (
  <g><rect x="2" y="3" width="20" height="18" rx="4" fill={c} /><T y={12 + s * 0.36} size={s} fill={fill}>{t}</T></g>
)
const Flame = ({ n }: { n: string }) => (
  <g>
    <path fill="#fb923c" d="M12 1.5c1 4.500 7.500 6.500 7.500 13a7.500 7.500 0 0 1-15 0c0-3 1.500-5 3-6.500 0 2 1 3 2 3.500-.5-4 1-7.500 2.500-10z" />
    {n && <T y={18} size={n.length > 2 ? 6.5 : n.length > 1 ? 8 : 10}>{n}</T>}
  </g>
)
const Shield = ({ n }: { n: string }) => (
  <g>
    <path fill="#94a3b8" d="M12 1.500l9 3.500v6c0 5.500-3.800 9.500-9 11.500C6.800 20.500 3 16.500 3 11V5z" />
    <T y={14.500} size={n.length > 3 ? 6 : n.length > 2 ? 7 : 9}>{n}</T>
  </g>
)
const Cup = ({ c, glyph }: { c: string; glyph?: string }) => (
  <g>
    <path fill={c} d="M6 2h12v6a6 6 0 0 1-12 0z" />
    <path d="M6 4H2.500v2.500A3.500 3.500 0 0 0 6 10M18 4h3.500v2.500A3.500 3.500 0 0 1 18 10" stroke={c} strokeWidth="1.800" fill="none" />
    <rect x="10.500" y="14" width="3" height="4" fill={c} />
    <rect x="7" y="18" width="10" height="3.500" rx="1" fill={c} opacity=".8" />
    {glyph && <T y={9} size={7}>{glyph}</T>}
  </g>
)
const Crown = ({ c }: { c: string }) => (
  <g fill={c}><path d="M2 6l5.500 4L12 3l4.500 7L22 6l-2 12H4z" /><rect x="4" y="19.500" width="16" height="2.500" rx="1" /></g>
)
const Heart = ({ c }: { c: string }) => <path fill={c} d="M12 21s-9-5.700-9-12a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6.300-9 12-9 12z" />
const Bubble = ({ c, t, s = 8 }: { c: string; t: string; s?: number }) => (
  <g>
    <path fill={c} d="M4 3h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-6 4v-4H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
    <T y={13.500} size={s}>{t}</T>
  </g>
)
const Stroke = ({ c, d, w = 2.4 }: { c: string; d: string; w?: number }) => (
  <path d={d} stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" fill="none" />
)

export const MORE_BADGES: BadgeDef[] = [
  // ---------- Chat ----------
  { id: 'shutterbug', group: 'Chat', name: 'Shutterbug', how: 'Send 10 pictures or clips.', progress: { of: 'images', goal: 10, unit: 'pictures' },
    icon: (<g><rect x="2" y="6" width="20" height="14" rx="3" fill="#60a5fa" /><path fill="#60a5fa" d="M8 3h8l1.500 3h-11z" /><circle cx="12" cy="13" r="4.500" fill={INK} /><circle cx="12" cy="13" r="2.500" fill="#bfdbfe" /></g>) },
  { id: 'film_roll', group: 'Chat', name: 'Film Roll', how: 'Send 100 pictures or clips.', progress: { of: 'images', goal: 100, unit: 'pictures' },
    icon: (<g><rect x="2" y="3" width="20" height="18" rx="2" fill="#a78bfa" /><g fill={INK}><rect x="4" y="5" width="2.500" height="2.500" /><rect x="4" y="10.700" width="2.500" height="2.500" /><rect x="4" y="16.500" width="2.500" height="2.500" /><rect x="17.500" y="5" width="2.500" height="2.500" /><rect x="17.500" y="10.700" width="2.500" height="2.500" /><rect x="17.500" y="16.500" width="2.500" height="2.500" /></g><rect x="8" y="5" width="8" height="14" rx="1" fill="#ede9fe" /></g>) },
  { id: 'link_dropper', group: 'Chat', name: 'Link Dropper', how: 'Post 25 messages that contain a link.', progress: { of: 'links', goal: 25, unit: 'links' },
    icon: <Stroke c="#38bdf8" w={2.600} d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" /> },
  { id: 'pen_pal', group: 'Chat', name: 'Pen Pal', how: 'Send direct messages to 10 different people.', progress: { of: 'peers', goal: 10, unit: 'people' },
    icon: (<g><rect x="2" y="5" width="20" height="14" rx="2.500" fill="#fbbf24" /><path d="M3 7l9 7 9-7" stroke={INK} strokeWidth="1.800" fill="none" strokeLinejoin="round" /></g>) },
  { id: 'globetrotter', group: 'Chat', name: 'Globetrotter', how: 'Send a message in 5 different servers.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#34d399" /><path d="M2 12h20M12 2c4 3 4 17 0 20M12 2c-4 3-4 17 0 20" stroke={INK} strokeWidth="1.500" fill="none" /></g>) },
  { id: 'quick_draw', group: 'Chat', name: 'Quick Draw', how: 'Answer a direct message within a minute, 25 times.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#1e293b" /><path fill="#facc15" d="M13 3L5.500 13.500H11L10 21l8-11h-5.500z" /></g>) },
  { id: 'curious', group: 'Chat', name: 'Curious', how: 'Ask 25 questions (messages with a question mark).', progress: { of: 'questions', goal: 25, unit: 'questions' },
    icon: <Disc c="#60a5fa" t="?" s={16} /> },
  { id: 'msg_5000', group: 'Chat', name: 'Hearthkeeper', how: 'Send 5,000 messages.', progress: { of: 'messages', goal: 5000, unit: 'messages' }, icon: <Bubble c="#fb923c" t="5K" /> },
  { id: 'msg_10000', group: 'Chat', name: 'Living Legend', how: 'Send 10,000 messages.', progress: { of: 'messages', goal: 10000, unit: 'messages' }, icon: <Bubble c="#fbbf24" t="10K" s={7} /> },

  // ---------- Social ----------
  { id: 'landlord', group: 'Social', name: 'Landlord', how: 'Create your first server.',
    icon: (<g><path fill="#fb923c" d="M12 2L2 11h3v10h14V11h3z" /><rect x="10" y="14" width="4" height="7" fill={INK} /></g>) },
  { id: 'packed_house', group: 'Social', name: 'Packed House', how: 'Have 10 or more members in a server you own.', icon: <Disc c="#4ade80" t="10+" s={9} /> },
  { id: 'social_butterfly', group: 'Social', name: 'Social Butterfly', how: 'Be a member of 5 servers.', progress: { of: 'servers', goal: 5, unit: 'servers' },
    icon: (<g><ellipse cx="7.500" cy="8" rx="5" ry="5.500" fill="#c084fc" /><ellipse cx="16.500" cy="8" rx="5" ry="5.500" fill="#c084fc" /><ellipse cx="8" cy="16.500" rx="3.500" ry="4.500" fill="#f0abfc" /><ellipse cx="16" cy="16.500" rx="3.500" ry="4.500" fill="#f0abfc" /><rect x="11" y="5" width="2" height="15" rx="1" fill={INK} /></g>) },
  { id: 'old_friends', group: 'Social', name: 'Old Friends', how: 'Stay friends with someone for 100 days.',
    icon: (<g><Heart c="#f87171" /><T y={15} size={8}>100</T></g>) },
  { id: 'instant_match', group: 'Social', name: 'Instant Match', how: 'Have a friend request accepted within a minute.',
    icon: (<g><Heart c="#f472b6" /><path fill="#fde047" d="M13 6.500L8.500 13H12l-1 4.500 4.500-6.500H12z" /></g>) },
  { id: 'daily_letters', group: 'Social', name: 'Daily Letters', how: 'Message the same person on 7 days in a row.',
    icon: (<g><rect x="3" y="4" width="18" height="17" rx="2.500" fill="#f5f5f4" /><rect x="3" y="4" width="18" height="5" rx="2" fill="#ef4444" /><T y={18} size={10}>7</T></g>) },
  { id: 'mutual_admiration', group: 'Social', name: 'Mutual Admiration', how: '@mention each other.',
    icon: (<g><circle cx="8" cy="12" r="7" fill="#818cf8" /><circle cx="16" cy="12" r="7" fill="#f472b6" opacity=".85" /><T y={15.500} size={10}>@</T></g>) },
  { id: 'bridge_builder', group: 'Social', name: 'Bridge Builder', how: 'Be the mutual friend of 3 pairs of people who then became friends.',
    icon: (<g><Stroke c="#fbbf24" w={2.600} d="M2 17h20M4 17v-4a8 8 0 0 1 16 0v4" /><path d="M8 17v-6M12 17V8M16 17v-6" stroke="#fbbf24" strokeWidth="1.500" /></g>) },

  // ---------- Voice ----------
  { id: 'silent_partner', group: 'Voice', name: 'Silent Partner', how: 'Stay muted for 30 minutes in a call with other people.',
    icon: (<g><rect x="8.500" y="2" width="7" height="12" rx="3.500" fill="#94a3b8" /><Stroke c="#94a3b8" w={2} d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" /><path d="M4 4l16 16" stroke="#f87171" strokeWidth="2.600" strokeLinecap="round" /></g>) },
  { id: 'movie_night', group: 'Voice', name: 'Movie Night', how: 'Share your screen for 2 hours while 3 or more others are in the call.', progress: { of: 'movie', goal: 120, per: 60, unit: 'minutes' },
    icon: (<g><rect x="2" y="9" width="20" height="12" rx="2" fill="#a78bfa" /><path fill="#e2e8f0" d="M2 8l2-5 5 1-2 5zM9 9l2-5 5 1-2 5zM16 9l2-5 4 1-1 5z" /></g>) },
  { id: 'on_repeat', group: 'Voice', name: 'On Repeat', how: 'Play the same song or video 3 times in one call.',
    icon: <Stroke c="#a78bfa" w={2.300} d="M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /> },
  { id: 'full_band', group: 'Voice', name: 'Full Band', how: 'Be in a call with 8 or more people at once.', icon: <Disc c="#f472b6" t="8+" s={10} /> },
  { id: 'first_in', group: 'Voice', name: 'First In', how: 'Be the first to join a call that grows to 3 or more people.',
    icon: (<g fill="#34d399"><rect x="5" y="2" width="2" height="20" /><path d="M7 3h13l-3 5 3 5H7z" /></g>) },
  { id: 'night_shift', group: 'Voice', name: 'Night Shift', how: 'Spend 3 hours in voice between midnight and 5 AM (your time).', progress: { of: 'night', goal: 180, per: 60, unit: 'minutes' },
    icon: (<g><path fill="#6366f1" d="M20 14.500A8.500 8.500 0 0 1 9.500 4 9 9 0 1 0 20 14.500z" /><circle cx="18" cy="6" r="1.500" fill="#fde047" /><circle cx="14" cy="3.500" r="1" fill="#fde047" /></g>) },
  { id: 'always_on', group: 'Voice', name: 'Always On', how: 'Spend 100 hours in voice channels in total.', progress: { of: 'voice', goal: 6000, per: 60, unit: 'minutes' },
    icon: <Stroke c="#4ade80" w={2.600} d="M12 3v8M6.500 6.500a8 8 0 1 0 11 0" /> },
  { id: 'radio_host', group: 'Voice', name: 'Radio Host', how: 'Listen for 10 hours in total with /music or /video.', progress: { of: 'listen', goal: 600, per: 60, unit: 'minutes' },
    icon: (<g><rect x="2" y="8" width="20" height="13" rx="2.500" fill="#f472b6" /><path d="M6 8L17 2" stroke="#f472b6" strokeWidth="1.800" strokeLinecap="round" /><circle cx="8" cy="14.500" r="3.500" fill={INK} /><path d="M14 12h5M14 16h5" stroke={INK} strokeWidth="1.600" strokeLinecap="round" /></g>) },
  { id: 'station_owner', group: 'Voice', name: 'Station Owner', how: 'Listen for 50 hours in total with /music or /video.', progress: { of: 'listen', goal: 3000, per: 60, unit: 'minutes' },
    icon: (<g><path d="M12 11l-4 11M12 11l4 11M9.500 18h5" stroke="#fb7185" strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="9" r="2.200" fill="#fb7185" /><Stroke c="#fb7185" w={1.800} d="M7.500 5a6.500 6.500 0 0 0 0 8M16.500 5a6.500 6.500 0 0 1 0 8" /></g>) },

  // ---------- Shop ----------
  { id: 'trendsetter', group: 'Shop', name: 'Trendsetter', how: 'Have one of your items bought by 5 different people.',
    icon: <Stroke c="#f472b6" w={2.700} d="M3 17l6-6 4 4 8-8M15 7h6v6" /> },
  { id: 'hit_single', group: 'Shop', name: 'Hit Single', how: 'Sell 25 copies of a single item.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#1e293b" /><circle cx="12" cy="12" r="6.500" fill="none" stroke="#475569" strokeWidth="1" /><circle cx="12" cy="12" r="3.500" fill="#f472b6" /><circle cx="12" cy="12" r="1" fill={INK} /></g>) },
  { id: 'first_customer', group: 'Shop', name: 'First Customer', how: "Be the first person to buy someone's item.", icon: <Disc c="#2dd4bf" t="1st" s={8} /> },
  { id: 'patron', group: 'Shop', name: 'Patron', how: 'Buy items from 5 different creators.', progress: { of: 'patrons', goal: 5, unit: 'creators' },
    icon: (<g><circle cx="12" cy="12" r="10" fill="#2dd4bf" /><path fill={INK} d="M12 18l-4.500-4.300a2.800 2.800 0 0 1 4.500-3.200 2.800 2.800 0 0 1 4.500 3.200z" /></g>) },
  { id: 'soup_kitchen', group: 'Shop', name: 'Soup Kitchen', how: 'Publish 10 community shop items.', progress: { of: 'published', goal: 10, unit: 'items' },
    icon: (<g><path fill="#fb923c" d="M3 10h18v2a8 8 0 0 1-8 8h-2a8 8 0 0 1-8-8z" /><rect x="2" y="8" width="20" height="2.500" rx="1" fill="#f59e0b" /><path d="M8 5c-1-1.500 1-2 0-3.500M12 5c-1-1.500 1-2 0-3.500M16 5c-1-1.500 1-2 0-3.500" stroke="#cbd5e1" strokeWidth="1.400" fill="none" strokeLinecap="round" /></g>) },
  { id: 'free_sample', group: 'Shop', name: 'Free Sample', how: 'Have a free item of yours picked up by 20 people.', icon: <Tile c="#4ade80" t="FREE" s={7} /> },
  { id: 'big_spender', group: 'Shop', name: 'Big Spender', how: 'Buy a single item for 400 Soup or more.',
    icon: (<g><path fill="#fbbf24" d="M9 2h6l-1.500 3h-3z" /><path fill="#f59e0b" d="M12 5c-6 0-9 6-9 11a5 5 0 0 0 5 6h8a5 5 0 0 0 5-6c0-5-3-11-9-11z" /><T y={17} size={9} fill="#78350f">$</T></g>) },
  { id: 'bargain_hunter', group: 'Shop', name: 'Bargain Hunter', how: 'Own 5 free shop items.', progress: { of: 'freebies', goal: 5, unit: 'items' },
    icon: (<g><path fill="#2dd4bf" d="M2 12.500V4a2 2 0 0 1 2-2h8.500l9.500 9.500a2 2 0 0 1 0 2.800l-7.200 7.200a2 2 0 0 1-2.800 0z" /><T x={9} y={12} size={8}>0$</T></g>) },
  { id: 'full_wardrobe', group: 'Shop', name: 'Full Wardrobe', how: 'Own at least one decoration, one frame and one effect.',
    icon: <Stroke c="#c084fc" w={2.200} d="M12 6a2 2 0 1 1 2 2l-2 1.500L2 17a1.500 1.500 0 0 0 1 2.500h18a1.500 1.500 0 0 0 1-2.500L12 9.500" /> },
  { id: 'wardrobe_change', group: 'Shop', name: 'Wardrobe Change', how: 'Change what you wear 20 times.', progress: { of: 'wardrobe', goal: 20, unit: 'changes' },
    icon: <Stroke c="#f472b6" w={2.600} d="M4 8h13l-3-3M20 16H7l3 3" /> },
  { id: 'penny_pincher', group: 'Shop', name: 'Penny Pincher', how: 'Hold 100 Soup or more for 30 days straight.', icon: <Disc c="#d97706" t="100" s={8} fill="#fffbeb" /> },
  { id: 'gift_giver', group: 'Shop', name: 'Gift Giver', how: 'Gift Soup to a friend.',
    icon: (<g><rect x="3" y="9" width="18" height="12" rx="1.500" fill="#ef4444" /><rect x="2" y="6" width="20" height="4.500" rx="1.500" fill="#f87171" /><rect x="10.500" y="6" width="3" height="15" fill="#fde047" /><path d="M12 6c-4-5-8 0-3 0zM12 6c4-5 8 0 3 0z" fill="#fde047" /></g>) },
  { id: 'santa', group: 'Shop', name: 'Santa', how: 'Gift 500 Soup to friends in total.', progress: { of: 'gifted', goal: 500, unit: 'Soup' },
    icon: (<g><path fill="#ef4444" d="M3 18c2-10 8-15 16-13-2 4-1 8 2 13z" /><rect x="2" y="17" width="20" height="4.500" rx="2.250" fill="#f5f5f4" /><circle cx="20" cy="5" r="2.500" fill="#f5f5f4" /></g>) },

  // ---------- Quests ----------
  { id: 'quest_first', group: 'Quests', name: 'Quest Taker', how: 'Claim your first quest reward.',
    icon: (<g><rect x="4" y="3" width="16" height="18" rx="2" fill="#fde68a" /><path d="M8 8h8M8 12h8M8 16h5" stroke="#78350f" strokeWidth="1.500" strokeLinecap="round" /></g>) },
  { id: 'quest_regular', group: 'Quests', name: 'Quest Regular', how: 'Claim 7 daily quests.', progress: { of: 'soloClaims', goal: 7, unit: 'quests' }, icon: <Disc c="#34d399" t="7" s={13} /> },
  { id: 'team_player', group: 'Quests', name: 'Team Player', how: 'Claim 5 community quests.', progress: { of: 'teamClaims', goal: 5, unit: 'quests' },
    icon: (<g fill="#60a5fa"><circle cx="8.500" cy="7.500" r="4" /><path d="M1 21c0-4.500 3.200-7.500 7.500-7.500S16 16.500 16 21z" /><circle cx="17" cy="8.500" r="3" /><path d="M16.500 13.500c3.800 0 6.500 2.600 6.500 6.500h-5.200c-.2-2.400-1.200-4.500-2.900-5.900.5-.1 1-.1 1.600-.1z" /></g>) },
  { id: 'daily_grind', group: 'Quests', name: 'Daily Grind', how: 'Claim a quest on 7 days in a row.',
    icon: (<g><rect x="3" y="4" width="18" height="17" rx="2.500" fill="#f5f5f4" /><rect x="3" y="4" width="18" height="5" rx="2" fill="#4ade80" /><path d="M8 14.500l3 3 5-6" stroke={INK} strokeWidth="2.200" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>) },
  { id: 'creeper_100', group: 'Quests', name: 'Creeper Slayer', how: 'Kill 100 creepers (counted from Minecraft).', progress: { of: 'creepers', goal: 100, unit: 'creepers' },
    icon: (<g><rect x="3" y="3" width="18" height="18" rx="2" fill="#4ade80" /><rect x="6" y="7" width="4" height="4" fill={INK} /><rect x="14" y="7" width="4" height="4" fill={INK} /><path fill={INK} d="M10 12h4v3h2v5h-2v-2h-4v2H8v-5h2z" /></g>) },
  { id: 'creeper_1000', group: 'Quests', name: 'Creeper Exterminator', how: 'Kill 1,000 creepers (counted from Minecraft).', progress: { of: 'creepers', goal: 1000, unit: 'creepers' },
    icon: (<g><rect x="3" y="3" width="18" height="18" rx="2" fill="#16a34a" stroke="#fbbf24" strokeWidth="1.500" /><rect x="6" y="7" width="4" height="4" fill={INK} /><rect x="14" y="7" width="4" height="4" fill={INK} /><path fill={INK} d="M10 12h4v3h2v5h-2v-2h-4v2H8v-5h2z" /></g>) },
  { id: 'linked_up', group: 'Quests', name: 'Linked Up', how: 'Link your Minecraft account.',
    icon: (<g><rect x="3" y="3" width="18" height="18" rx="1.500" fill="#92400e" /><rect x="3" y="3" width="18" height="6" fill="#4ade80" /></g>) },

  // ---------- Profile ----------
  { id: 'mood_swing', group: 'Profile', name: 'Mood Swing', how: 'Use all four statuses: Online, Idle, Do Not Disturb and Invisible.',
    icon: (<g><circle cx="7" cy="7" r="4.500" fill="#4ade80" /><circle cx="17" cy="7" r="4.500" fill="#fbbf24" /><circle cx="7" cy="17" r="4.500" fill="#ef4444" /><circle cx="17" cy="17" r="4.500" fill="#94a3b8" /></g>) },
  { id: 'fully_loaded', group: 'Profile', name: 'Fully Loaded', how: 'Have a picture, a bio, a decoration, a frame, an effect and 5 badges on show at once.',
    icon: (<g><rect x="2" y="4" width="20" height="16" rx="3" fill="#fb7185" /><circle cx="8.500" cy="11" r="3" fill={INK} /><path d="M14 9h5M14 13h4" stroke={INK} strokeWidth="1.800" strokeLinecap="round" /><path d="M4.500 18c.5-2.500 2-3.500 4-3.500s3.500 1 4 3.500z" fill={INK} /></g>) },
  { id: 'makeover', group: 'Profile', name: 'Makeover', how: 'Change your profile picture 5 times.', progress: { of: 'avatars', goal: 5, unit: 'changes' },
    icon: (<g><path d="M5 20L16 9" stroke="#c084fc" strokeWidth="3" strokeLinecap="round" /><path fill="#fde047" d="M17 2l1.200 3.300L21.500 6.500l-3.300 1.200L17 11l-1.200-3.300-3.300-1.200 3.300-1.200z" /></g>) },
  { id: 'home_screen', group: 'Profile', name: 'Home Screen', how: 'Open the site installed as an app on your device.',
    icon: (<g><rect x="6" y="2" width="12" height="20" rx="3" fill="#38bdf8" /><rect x="8" y="5" width="8" height="12" rx="1" fill={INK} /><circle cx="12" cy="19.500" r="1" fill={INK} /></g>) },
  { id: 'sound_check', group: 'Profile', name: 'Sound Check', how: 'Press the Test sound button in Settings.',
    icon: (<g><path fill="#fbbf24" d="M3 9h4l6-5v16l-6-5H3z" /><Stroke c="#fbbf24" w={2} d="M16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12" /></g>) },
  { id: 'showroom', group: 'Profile', name: 'Showroom', how: 'Show 10 badges on your profile.',
    icon: (<g><rect x="2" y="3" width="20" height="18" rx="2.500" fill="#a78bfa" /><rect x="5" y="6" width="14" height="12" rx="1" fill={INK} /><path fill="#fde047" d="M12 8l1.200 2.600 2.800.3-2.100 1.900.6 2.800L12 14.200 9.500 15.600l.6-2.800L8 10.900l2.800-.3z" /></g>) },
  { id: 'trophy_case', group: 'Profile', name: 'Trophy Case', how: 'Show 20 badges on your profile.', icon: <Cup c="#a78bfa" /> },

  // ---------- Habits ----------
  { id: 'streak_14', group: 'Habits', name: 'Two Weeks In', how: 'Open the site 14 days in a row.', progress: { of: 'streak', goal: 14, unit: 'days' }, icon: <Flame n="14" /> },
  { id: 'streak_60', group: 'Habits', name: 'Sixty Strong', how: 'Open the site 60 days in a row.', progress: { of: 'streak', goal: 60, unit: 'days' }, icon: <Flame n="60" /> },
  { id: 'streak_100', group: 'Habits', name: 'Centurion', how: 'Open the site 100 days in a row.', progress: { of: 'streak', goal: 100, unit: 'days' }, icon: <Flame n="100" /> },
  { id: 'streak_365', group: 'Habits', name: 'Year of Soup', how: 'Open the site 365 days in a row.', progress: { of: 'streak', goal: 365, unit: 'days' }, icon: <Flame n="365" /> },
  { id: 'veteran_500', group: 'Habits', name: 'Old Guard', how: 'Have an account that is 500 days old.', icon: <Shield n="500" /> },
  { id: 'veteran_1000', group: 'Habits', name: 'Ancient', how: 'Have an account that is 1,000 days old.', icon: <Shield n="1000" /> },
  { id: 'comeback_kid', group: 'Habits', name: 'Comeback Kid', how: 'Come back after being away for 30 days or more.',
    icon: <Stroke c="#38bdf8" w={2.600} d="M4 12a8 8 0 1 0 3-6.200M4 4v5h5" /> },
  { id: 'streak_saver', group: 'Habits', name: 'Streak Saver', how: 'Open the site in the last 5 minutes of the day to keep a streak alive.',
    icon: (<g><circle cx="12" cy="14" r="8" fill="#f97316" /><path d="M12 14V9M9 2h6" stroke={INK} strokeWidth="2" strokeLinecap="round" /></g>) },
  { id: 'weekend_warrior', group: 'Habits', name: 'Weekend Warrior', how: 'Open the site on a weekend, 8 different weekends.',
    icon: <Stroke c="#fb7185" w={3} d="M4 4l16 16M20 4L4 20" /> },
  { id: 'dawn_to_dusk', group: 'Habits', name: 'Dawn to Dusk', how: 'Send a message before 7 AM and another after 10 PM on the same day (your time).',
    icon: (<g><path fill="#fbbf24" d="M12 2a10 10 0 0 0 0 20z" /><path fill="#818cf8" d="M12 2a10 10 0 0 1 0 20z" /></g>) },
  { id: 'dnd_8h', group: 'Habits', name: 'Do Not Disturb Me', how: 'Stay on Do Not Disturb for 8 hours.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#ef4444" /><rect x="6" y="10.500" width="12" height="3" rx="1.500" fill="#fff" /></g>) },

  // ---------- Seasonal (only on the day) ----------
  { id: 'auld_lang_syne', group: 'Seasonal', name: 'Auld Lang Syne', how: 'Be in a voice call at midnight on New Year (your time).',
    icon: (<g><path fill="#fbbf24" d="M12 2l1.500 6.500L20 10l-6.500 1.500L12 18l-1.500-6.500L4 10l6.500-1.500z" /><path fill="#f472b6" d="M19 15l.8 2.200L22 18l-2.200.8L19 21l-.8-2.200L16 18l2.200-.8z" /></g>) },
  { id: 'pi_day', group: 'Seasonal', name: 'Pi Day', how: 'Open the site on March 14.', icon: <Disc c="#fb923c" t="π" s={15} /> },
  { id: 'may_4th', group: 'Seasonal', name: 'May the 4th', how: 'Open the site on May 4.',
    icon: (<g><rect x="10.500" y="2" width="3" height="14" rx="1.500" fill="#38bdf8" /><rect x="9" y="16" width="6" height="6" rx="1" fill="#94a3b8" /></g>) },
  { id: 'leap_day', group: 'Seasonal', name: 'Leap Day', how: 'Open the site on February 29.', icon: <Disc c="#4ade80" t="29" s={10} /> },
  { id: 'friday_13', group: 'Seasonal', name: 'Friday the 13th', how: 'Open the site on a Friday the 13th.', icon: <Disc c="#7f1d1d" t="13" s={10} fill="#f5f5f4" /> },
  { id: 'april_fools', group: 'Seasonal', name: 'April Fools', how: 'Open the site on April 1.', icon: <Disc c="#fde047" t="4/1" s={8} /> },
  { id: 'valentine', group: 'Seasonal', name: 'Valentine', how: "Open the site on Valentine's Day (February 14).", icon: <Heart c="#f472b6" /> },
  { id: 'hearth_birthday', group: 'Seasonal', name: 'Hearth Birthday', how: "Open the site on the anniversary of the site's very first account.", icon: <Flame n="" /> },

  // ---------- Weekly (live: you lose them when someone passes you) ----------
  { id: 'jukebox_week', group: 'Weekly', name: 'Jukebox Champion', how: 'Play the most songs or videos in the last 7 days (at least 5). You lose it if someone passes you.', icon: <Cup c="#a78bfa" glyph="♪" /> },
  { id: 'networker_week', group: 'Weekly', name: 'Networker of the Week', how: 'Message the most different people in the last 7 days (at least 3). You lose it if someone passes you.', icon: <Cup c="#2dd4bf" glyph="@" /> },
  { id: 'spender_week', group: 'Weekly', name: 'Big Spender of the Week', how: 'Spend the most Soup in the shop in the last 7 days (at least 100). You lose it if someone passes you.', icon: <Cup c="#f59e0b" glyph="$" /> },
  { id: 'seller_week', group: 'Weekly', name: 'Hot Seller of the Week', how: 'Earn the most Soup from sales in the last 7 days (at least 50). You lose it if someone passes you.', icon: <Cup c="#4ade80" glyph="$" /> },
  { id: 'streak_king', group: 'Weekly', name: 'Streak King', how: 'Have the longest login streak on the site right now (at least 7 days). You lose it if someone passes you.', icon: <Crown c="#fb923c" /> },

  // ---------- Secret ----------
  { id: 'indoor_voice', group: 'Secret', secret: true, name: 'Indoor Voice', how: 'Send a message of 20 or more characters in ALL CAPS.', icon: <Tile c="#f87171" t="CAPS" s={7} /> },
  { id: 'wrong_number', group: 'Secret', secret: true, name: 'Wrong Number', how: 'Leave a voice call within 5 seconds of joining it.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#94a3b8" /><path fill={INK} d="M8 6.500l2 .8.8 3-1.300 1a7.500 7.500 0 0 0 3.500 3.500l1-1.300 3 .8.8 2-1.500 1.500C9.500 18.500 5.500 14.500 5.500 8z" /></g>) },
  { id: 'lurker', group: 'Secret', secret: true, name: 'Lurker', how: 'Spend 5 hours in voice without ever sending a message, on an account over a week old.',
    icon: (<g><path fill="#94a3b8" d="M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7z" /><circle cx="12" cy="12" r="3.500" fill={INK} /></g>) },
  { id: 'leet', group: 'Secret', secret: true, name: 'Leet', how: 'Have exactly 1337 Soup.', icon: <Tile c="#22d3ee" t="1337" s={7} /> },
  { id: 'soup_not_found', group: 'Secret', secret: true, name: 'Soup Not Found', how: 'Have exactly 404 Soup.', icon: <Tile c="#fb923c" t="404" s={9} /> },
  { id: 'pi_soup', group: 'Secret', secret: true, name: 'Soup Pi', how: 'Have exactly 314 Soup.', icon: <Disc c="#a78bfa" t="π" s={15} /> },
  { id: 'dethroned', group: 'Secret', secret: true, name: 'Dethroned', how: 'Lose the Soup Tycoon crown to someone who passes you.',
    icon: (<g><Crown c="#94a3b8" /><path d="M3 21L21 3" stroke="#f87171" strokeWidth="2.600" strokeLinecap="round" /></g>) },
  { id: 'usurper', group: 'Secret', secret: true, name: 'Usurper', how: 'Take the Soup Tycoon crown from the person who had it.', icon: <Crown c="#ef4444" /> },
  { id: 'rags_to_riches', group: 'Secret', secret: true, name: 'Rags to Riches', how: 'Go from the Empty Bowl to Soup Tycoon.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#fbbf24" /><path d="M12 18V7M7 11.500l5-5 5 5" stroke={INK} strokeWidth="2.600" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>) },
  { id: 'speedrun', group: 'Secret', secret: true, name: 'Speedrun', how: 'Earn 5 badges within 24 hours of joining.',
    icon: (<g><circle cx="12" cy="14" r="8" fill="#38bdf8" /><path d="M9 2h6M12 14V9" stroke={INK} strokeWidth="2" strokeLinecap="round" /><path fill="#fde047" d="M13 8l-4 6h3l-1 4 4-6h-3z" /></g>) },
  { id: 'rubber_duck', group: 'Secret', secret: true, name: 'Rubber Duck', how: 'Send a message that is just "quack".',
    icon: (<g><ellipse cx="11" cy="16" rx="8" ry="5.500" fill="#fde047" /><circle cx="15" cy="8" r="5" fill="#fde047" /><path fill="#fb923c" d="M19 8l4 1.500-4 1.500z" /><circle cx="16" cy="7" r="1" fill={INK} /></g>) },
  { id: 'konami', group: 'Secret', secret: true, name: 'Konami', how: 'Enter the Konami code (↑↑↓↓←→←→BA) while your badge list is open.',
    icon: (<g><rect x="2" y="7" width="20" height="11" rx="5" fill="#94a3b8" /><path fill={INK} d="M7 10h2v2h2v2H9v2H7v-2H5v-2h2z" /><circle cx="16" cy="11" r="1.500" fill="#f87171" /><circle cx="19" cy="14" r="1.500" fill="#60a5fa" /></g>) },
  { id: 'archaeologist', group: 'Secret', secret: true, name: 'Archaeologist', how: 'Scroll all the way back to the very first message of a server.',
    icon: (<g><path d="M4 20L16 8" stroke="#a8a29e" strokeWidth="3" strokeLinecap="round" /><path fill="#d6a46c" d="M12 3c6 0 9 3 9 9-3-1-6-1-9 1z" /></g>) },
  { id: 'alone_together', group: 'Secret', secret: true, name: 'Alone Together', how: 'Be in a call with just one friend, nobody else, for 2 hours.',
    icon: (<g><circle cx="8" cy="12" r="5" fill="#f472b6" /><circle cx="16" cy="12" r="5" fill="#818cf8" /><path d="M4 22h16" stroke="#94a3b8" strokeWidth="1.800" strokeLinecap="round" /></g>) },
  { id: 'emoji_only', group: 'Secret', secret: true, name: 'Emoji Only', how: 'Send a message that is nothing but emoji.',
    icon: (<g><circle cx="12" cy="12" r="10" fill="#fcd34d" /><circle cx="8.500" cy="10" r="1.500" fill={INK} /><circle cx="15.500" cy="10" r="1.500" fill={INK} /><path d="M7.500 14.500a5 5 0 0 0 9 0z" fill={INK} /></g>) },
  { id: 'hundred_club', group: 'Secret', secret: true, name: 'Hundred Club', how: 'Earn 100 badges in total.', icon: <Disc c="#fbbf24" t="100" s={8} /> },
]
