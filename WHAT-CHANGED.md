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

## 1. Supabase (SQL Editor)
Run `supabase/migration-004-status-mute-community.sql` ONCE (after 002 and 003, which you already ran).
The "destructive operations" warning is harmless. Do the SQL first.

## 2. Deploy
Copy everything into your repo folder (replace files), Commit, Push. Cloudflare rebuilds in
about a minute. Then Ctrl+F5.
