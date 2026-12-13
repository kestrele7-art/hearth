# Update 12: real Minecraft kill tracking

1. Run `supabase/migration-011-minecraft-tracking.sql` once (after 010) and redeploy the website.
2. On the computer that runs your Minecraft server, set up `minecraft-bridge/` (see its README.md, about 5 minutes).
3. Players press **Link Minecraft** on the Quests page, then type `!link CODE` in Minecraft chat.

Creeper quests are now counted from the game (no more +1 buttons on them). Only kills made after joining the quest count.

# Update 11: Quests

Run `supabase/migration-010-quests.sql` once (after 009), then redeploy. A new **Quests** tab appears next to Shop.

- **Daily quest** (🍲 20): kill 20 creepers in Minecraft. Join it, tap +1 / +5 as you go, then claim.
- **Community quest** (🍲 35): everyone who joins adds to ONE shared total of 50 creepers for the day. When it fills up, everyone who helped (at least 1) can claim.
- Both reset at midnight UTC. Progress is on your honor (a website cannot see inside Minecraft).
- Add or change quests in the list inside the SQL file and run it again.

# Update 10: creator earnings, @mentions, typing indicator

Run `supabase/migration-009-earnings-mentions-typing.sql` once (after 008), then redeploy.

- **Creator earnings.** Creators now earn 80% of the price of every community item sold (the rest leaves the economy), and use their own items for free instead of paying themselves. Change the cut by editing `creator_cut` in the SQL (and `CREATOR_CUT_PERCENT` in `src/lib/util.ts`) and running the block again. Shop > **My items** shows total earned, sales per item, and recent sales with buyer names. Sales from before this update are not counted.
- **@mentions.** Type `@` in any chat for a name picker (arrows, Enter or Tab, Esc). Mentioned names are highlighted, and messages that mention you get an amber stripe. Mentioned people still get a push (and an in-app ding) when they muted the server; Do Not Disturb stays silent.
- **Typing indicator.** "Sam is typing…" above the message box, sent over a live channel, nothing stored. The database only lets people who can read that chat listen or send.

# Update 9: friend request notifications

A chime and a push notification when you get a friend request or someone accepts yours. Do Not Disturb stays silent. Run `supabase/migration-008-friend-push.sql` once (after 005), then redeploy.

# Update 8: call join and leave sounds

A rising "buh-doop" plays when you or someone in your call joins, and a falling one when they leave. No SQL needed, just redeploy.

# Update 7: profile effects from your own art

Create an item > Profile Effect > My own art. Upload a transparent PNG/GIF/WebP (about 640x480, max 3 MB); it covers the profile card behind the text. Run `supabase/migration-007-art-effects.sql` once (after 006), then redeploy.

# Update 6: community decorations from your own art

In Shop > Community Shop > Create an item > Avatar Decoration, pick **My own art** and upload a
PNG, GIF, animated PNG or animated WebP (square transparent canvas, 96 to 1024 px, max 3 MB).
The art is drawn centered on the profile picture; the slider sets how wide your canvas is compared
to the picture (the art in `wolf-decoration/` uses 1.50). The Colored ring option still works as before.

Run `supabase/migration-006-art-decorations.sql` ONCE in the Supabase SQL Editor (after 004).
Then redeploy the site. Nothing else changes.

# Cheeto muncher v4 (complete project)

Your WHOLE project with everything from before, plus:

- Statuses: Online, Idle (also automatic after 5 quiet minutes), Do Not Disturb, Invisible.
  Click your name at the bottom-left to change it.
- The site is now called "Cheeto muncher" (tab title and login screen).
- Upbeat "ding" when a message arrives (servers and DMs). No sound for your own messages,
  the chat you are looking at, or while you are on Do Not Disturb.
  Settings has a Message sound on/off and a Test button.
- Per-server notifications: the 🔔 On / 🔕 Off button at the top of each server.
  Muted servers show a 🔕 on their icon. Saved to your account.
- Shop > Community Shop: anyone can create decorations, frames and effects for free,
  set the Soup price (0-500) and who can see it (Public / Friends only / Private),
  change that later, or remove it from the shop. Everyone, creator included, pays Soup
  credits to use an item. Removed items stay with people who already bought them.

- Screen sharing in voice calls: press "🖥️ Share screen" in the call bar, then pick your
  whole screen, a single window (like Minecraft) or a browser tab. Everyone in the call
  sees it on top of their screen (Bigger / Fullscreen / Hide / stream sound on-off).
  Pick a quality first: 720p 30fps (light), 1080p 30fps, or 1080p 60fps (games).
  No new SQL is needed for this.

- Push notifications (phone + computer): a banner for new messages even when the site is
  closed. Turn it on per device in Settings > Push notifications. Muted servers and Do Not
  Disturb stay silent; if you are looking at the site, you just hear the ding instead.
  This needs the one-time setup in "Push notifications setup" below.

## 1. Supabase (SQL Editor)
Run `supabase/migration-004-status-mute-community.sql` ONCE (after 002 and 003, which you already ran).
The "destructive operations" warning is harmless. Do the SQL first.

## 2. Deploy
Copy everything into your repo folder (replace files), Commit, Push. Cloudflare rebuilds in
about a minute. Then Ctrl+F5.

## Push notifications setup (one time, about 10 minutes)
1. On your computer (needs Node.js): open a terminal in the project folder and run
   `node scripts/make-push-keys.mjs`. It prints 4 values.
2. Cloudflare > Workers & Pages > your project > Settings > Variables and Secrets > add, for
   Production: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY (Secret), VAPID_SUBJECT (your email as
   mailto:you@example.com) and PUSH_SECRET (Secret). Then Deployments > Retry/redeploy so they apply.
3. Supabase SQL Editor: run `supabase/migration-005-push.sql` once.
4. Open `supabase/push-settings.sql`, put your real site address and the same PUSH_SECRET in it, run it.
5. Push the new code to GitHub (Cloudflare rebuilds). Open the site > Settings > Push
   notifications > Turn on > Send test.
iPhone/iPad: Safari > Share > "Add to Home Screen", open the app from the Home Screen, THEN turn it on
(Apple only allows push for Home Screen apps, iOS 16.4 or newer).

## Your site is a Cloudflare WORKER (not Pages)
The `/functions` folder only works on Pages. For a Worker, the files `wrangler.jsonc` and
`worker/index.ts` make /api/push (and /api/turn) work. The name inside wrangler.jsonc ("hearth")
must match your Worker's name in the Cloudflare dashboard.
