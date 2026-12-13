# Minecraft bridge (real quest tracking)

Counts creeper kills automatically, so nobody has to tap +1.

**Works with:** Minecraft Java Edition servers (vanilla, Paper, Spigot, Fabric...) that you run on a
computer you control. **Does not work with:** Bedrock, or hosts where you cannot run your own programs
(Aternos and similar).

## One-time setup

1. Supabase > SQL Editor: run `supabase/migration-011-minecraft-tracking.sql` (after 010).
2. In the SQL Editor run this and copy the result:

       select value from private.mc_config where key = 'secret';

3. On the computer that runs your Minecraft server, put this `minecraft-bridge` folder anywhere.
   Copy `config.example.json` to `config.json` and fill in:
   - `server_dir`: the folder that contains `server.properties`
   - `supabase_url` and `supabase_publishable_key`: the same two values your website uses
   - `server_secret`: what you copied in step 2 (keep it private; never put it on the website)
4. Start it (needs Python 3.8 or newer, nothing to install):

       python3 hearth_bridge.py

   Leave it running next to the server (a second terminal window, or start it with the server).
5. Redeploy the website.

## Players

1. Open **Quests** on the site, press **Link Minecraft** and copy the 6-letter code (valid 10 minutes).
2. In Minecraft chat type `!link CODE`. Within about 30 seconds the Quests page shows "Linked".
3. Join a quest on the site, then go kill creepers. Only kills made **after joining** count.

## Good to know

- Minecraft writes stats about every 5 minutes and when a player leaves, so progress can lag a few minutes.
  Running `/save-all` in the server console makes it instant.
- Kills made before the bridge first started never count.
- The program only reads the stats files and the chat log. It never changes your world.
- The secret lets a program report kills for anyone, so treat it like a password. To change it:
  `update private.mc_config set value = 'new-secret' where key = 'secret';`
- Add more mobs in `config.json` (`"zombie": "minecraft:zombie"`), then add a quest with `track = 'zombie'`.
- Kills in creative mode or from spawn eggs are counted too; this is based on Minecraft's own stats.
- Test without waiting: `python3 hearth_bridge.py --once`
