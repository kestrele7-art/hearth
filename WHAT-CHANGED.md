# Hearth v3 (complete project)

This is your WHOLE project with everything included: voice speaking ring, chat images,
server icons/banners, Soup credits, the Shop, and customizable profiles.
Nothing was removed from your original. You can replace your repo contents with this.

## 1. Supabase (SQL Editor, run in this order, each one once)
   1. supabase/migration-002-features.sql
   2. supabase/migration-003-shop-profiles.sql
   (The "destructive operations" warning is harmless: they only replace their own rules.)

## 2. Deploy
   Copy everything in this folder into your hearth repo folder (replace files),
   GitHub Desktop > Commit > Push. Cloudflare rebuilds in about a minute. Then Ctrl+F5.
   Do the SQL first.

## How to tell you have the right version
   - src/components/ShopView.tsx, ProfileDialog.tsx and src/lib/cosmetics.tsx exist.
   - Left sidebar on the Friends screen has a "Shop" row under "Friends".
