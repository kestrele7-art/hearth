#!/usr/bin/env python3
"""
Hearth Minecraft bridge.

Run this on the same computer as your Minecraft (Java Edition) server. It does two things:

  1. Kill tracking: Minecraft keeps every player's kill counts in <world>/stats/<uuid>.json.
     This program notices when a count goes up and tells your site.
  2. Account linking: a player types   !link CODE   in Minecraft chat (the code comes from the
     Quests page on your site). The program sees that in logs/latest.log and links the accounts.

Needs only Python 3.8+ (nothing to install).   Start it with:   python3 hearth_bridge.py
Minecraft saves stats about every 5 minutes and when a player leaves, so kills show up on the
site after a short delay. Kills made before the program was first started are never counted.
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

LINK_RE = re.compile(r": (?:\[Not Secure\] )?<(?P<name>\w{1,16})> !link (?P<code>[A-Za-z0-9]{6})\s*$")
CHUNK = 20  # kills per report


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


class Bridge:
    def __init__(self, cfg):
        self.url = cfg["supabase_url"].rstrip("/")
        self.key = cfg["supabase_publishable_key"]
        self.secret = cfg["server_secret"]
        self.server_dir = Path(cfg["server_dir"]).expanduser()
        self.mobs = cfg.get("mobs", {"creeper": "minecraft:creeper"})  # site name -> Minecraft id
        self.state_path = Path(cfg.get("state_file", Path(__file__).with_name("bridge-state.json")))
        self.state = self._load_state()
        self.log_path = self.server_dir / "logs" / "latest.log"
        self.log_pos = None
        self.log_ino = None

    # ---- talking to the site ------------------------------------------------
    def rpc(self, fn, body):
        req = urllib.request.Request(
            f"{self.url}/rest/v1/rpc/{fn}",
            data=json.dumps(body).encode(),
            headers={"apikey": self.key, "Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as r:
                return json.loads(r.read() or b"null")
        except urllib.error.HTTPError as e:
            try:
                msg = json.loads(e.read()).get("message", "")
            except Exception:
                msg = ""
            raise RuntimeError(f"{fn}: {e.code} {msg}".strip())

    # ---- remembered numbers -------------------------------------------------
    def _load_state(self):
        try:
            return json.loads(self.state_path.read_text())
        except Exception:
            return {"initialized": False, "kills": {}}

    def _save_state(self):
        tmp = self.state_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.state))
        os.replace(tmp, self.state_path)

    # ---- kills --------------------------------------------------------------
    def stats_dir(self):
        level = "world"
        props = self.server_dir / "server.properties"
        if props.exists():
            for line in props.read_text(errors="replace").splitlines():
                if line.startswith("level-name="):
                    level = line.split("=", 1)[1].strip() or "world"
        return self.server_dir / level / "stats"

    def read_kills(self, path):
        data = json.loads(path.read_text())
        killed = data.get("stats", {}).get("minecraft:killed", {})
        return {site: int(killed.get(mc, 0)) for site, mc in self.mobs.items()}

    def scan_kills(self):
        folder = self.stats_dir()
        if not folder.is_dir():
            log(f"Cannot find {folder}. Check server_dir in config.json.")
            return
        known = self.state["kills"]
        first_run = not self.state["initialized"]
        changed = False
        for f in sorted(folder.glob("*.json")):
            try:
                player = str(uuid.UUID(f.stem))
                now = self.read_kills(f)
            except Exception:
                continue  # not a player file, or half-written: try again next time
            before = known.get(player)
            if before is None:
                # First time we see this player. On the very first run that is their old history,
                # which must not count. Later on it is a brand new player, so everything counts.
                before = dict(now) if first_run else {m: 0 for m in now}
                known[player] = dict(before)
                changed = True
            for mob, total in now.items():
                last = before.get(mob, 0)
                if total < last:  # stats were reset
                    known[player][mob] = total
                    changed = True
                    continue
                delta = total - last
                while delta > 0:
                    step = min(delta, CHUNK)
                    try:
                        counted = self.rpc("mc_report_kills", {"p_secret": self.secret, "p_uuid": player, "p_mob": mob, "p_amount": step})
                    except Exception as e:
                        log("Could not report kills (will retry):", e)
                        break
                    known[player][mob] = known[player].get(mob, 0) + step
                    changed = True
                    delta -= step
                    if counted:
                        log(f"{player}: {step} {mob} kill(s), {counted} counted for quests")
        if first_run:
            self.state["initialized"] = True
            changed = True
        if changed:
            self._save_state()

    # ---- linking through chat -----------------------------------------------
    def new_log_lines(self):
        try:
            st = self.log_path.stat()
        except FileNotFoundError:
            return []
        if self.log_pos is None:  # first look: skip everything already in the log
            self.log_pos, self.log_ino = st.st_size, st.st_ino
            return []
        if st.st_ino != self.log_ino or st.st_size < self.log_pos:  # the server started a new log
            self.log_pos, self.log_ino = 0, st.st_ino
        with open(self.log_path, "rb") as fh:
            fh.seek(self.log_pos)
            chunk = fh.read()
        end = chunk.rfind(b"\n")
        if end < 0:
            return []
        self.log_pos += end + 1
        return chunk[:end].decode("utf-8", errors="replace").splitlines()

    def uuid_of(self, name):
        try:
            cache = json.loads((self.server_dir / "usercache.json").read_text())
        except Exception:
            return None
        for entry in cache:
            if entry.get("name", "").lower() == name.lower():
                return entry.get("uuid")
        return None

    def handle_links(self):
        for line in self.new_log_lines():
            m = LINK_RE.search(line)
            if not m:
                continue
            name, code = m["name"], m["code"]
            player = self.uuid_of(name)
            if not player:
                log(f"{name} tried to link, but is not in usercache.json yet. Ask them to rejoin and try again.")
                continue
            try:
                site_name = self.rpc("mc_link", {"p_secret": self.secret, "p_code": code, "p_uuid": player, "p_name": name})
                log(f"Linked Minecraft {name} to site user {site_name}")
            except Exception as e:
                log(f"Link for {name} failed:", e)

    def run_once(self):
        self.handle_links()
        self.scan_kills()


def main():
    ap = argparse.ArgumentParser(description="Reports Minecraft kills to your Hearth site.")
    ap.add_argument("--config", default=str(Path(__file__).with_name("config.json")))
    ap.add_argument("--once", action="store_true", help="check one time and exit (for testing)")
    args = ap.parse_args()
    try:
        cfg = json.loads(Path(args.config).read_text())
        Bridge(cfg)  # fail early on missing keys
    except FileNotFoundError:
        sys.exit(f"No config file at {args.config}. Copy config.example.json to config.json and fill it in.")
    except KeyError as e:
        sys.exit(f"config.json is missing {e}")
    bridge = Bridge(cfg)
    interval = max(5, int(cfg.get("check_every_seconds", 30)))
    log(f"Watching {bridge.stats_dir()} every {interval}s. Players link with  !link CODE  in chat.")
    while True:
        try:
            bridge.run_once()
        except Exception as e:  # never die because of one bad moment
            log("Problem (continuing):", e)
        if args.once:
            return
        time.sleep(interval)


if __name__ == "__main__":
    main()
