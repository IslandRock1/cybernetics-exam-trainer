# Cybernetics Arena — leaderboard server

Zero-dependency Node server for the Cybernetics Exam Trainer. It serves the built
`Cybernetics_Exam_Trainer.html` and the leaderboard API from one process.

- **Default port:** `8086`
- **Requirements:** Node.js **24+** (tested on Node 26; older 22.x may need
  `--experimental-sqlite`)
- **Dependencies:** none — no `npm install` needed
- **Database:** `server/data/trainer.db` by default

## Quick start

From the repository root:

```powershell
# 1. Build the single-file app
python trainer/build.py

# 2. Optional but recommended: set an admin key
$env:ADMIN_KEY = "choose-a-long-secret"

# 3. Start the server
node server/server.js
```

Then open:

- **Hosted instance:** <https://cyberneticsleaderboard.oysteinmb.no>
- **This machine:** <http://localhost:8086>
- **Other devices on the LAN:** `http://YOUR-MACHINE-IP:8086`

The server creates the database on first run. The app works offline; the Arena
queues XP locally and syncs when the server is reachable.

You can also use `npm start` from inside `server/` (it runs the same file).

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8086` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address; `0.0.0.0` makes it reachable on the LAN |
| `ADMIN_KEY` | *(unset)* | Enables the admin endpoints and admin panel. If unset, admin access is disabled |
| `DB_PATH` | `server/data/trainer.db` | SQLite database location |
| `TZ` | system timezone | Timezone used to decide when the weekly board starts (Monday 00:00) |

PowerShell example:

```powershell
$env:PORT = "8086"
$env:HOST = "0.0.0.0"
$env:ADMIN_KEY = "a-long-random-secret"
$env:DB_PATH = "C:\CyberneticsArena\trainer.db"
node server/server.js
```

The app itself resolves the API URL automatically when it is served by this
server. If you open `Cybernetics_Exam_Trainer.html` as a local file instead,
enter `https://cyberneticsleaderboard.oysteinmb.no` (or your own server URL) in
**Settings → Arena & leaderboard → Server URL**.

## Letting other devices connect

The hosted instance at <https://cyberneticsleaderboard.oysteinmb.no> is
reachable from anywhere. The steps below are for running your own copy on a LAN.

1. Find the machine's LAN IP:

   ```powershell
   ipconfig
   ```

   Look for the IPv4 address, e.g. `192.168.1.20`.

2. Allow the port through the Windows firewall (run PowerShell as admin):

   ```powershell
   New-NetFirewallRule -DisplayName "Cybernetics Arena 8086" `
     -Direction Inbound -Protocol TCP -LocalPort 8086 -Action Allow
   ```

3. Open `http://192.168.1.20:8086` on the other device.

On Linux, allow the port with `ufw allow 8086/tcp` or the equivalent for your
firewall.

> Locally the server speaks plain HTTP, which is fine on a trusted home/class
> LAN. The hosted instance is served over HTTPS at
> <https://cyberneticsleaderboard.oysteinmb.no>. If you expose your own copy to
> the public internet, put it behind HTTPS (Caddy, nginx, or a tunnel) and
> never send the admin key over plain HTTP.

## Joining and recovering a profile

- Each player picks a **nickname**; the server reserves it case-insensitively.
- Joining returns a **recovery code** such as `CYBE-XXXX-XXXX-XXXX-XXXX`.
- The recovery code is shown in the Arena and in Settings. Save it.
- On another device, use **Arena → Already joined? Restore this profile**.
- Restoring rotates the player token and the recovery code, so the previous
  device is signed out. Save the new code.

There are no passwords or email addresses.

## Admin tools

Set `ADMIN_KEY` before starting the server. Then:

- **In the app:** **Settings → Arena & leaderboard → Admin tools**, paste the
  key, and load players. You can rename, hide, or delete players.
- **With curl / PowerShell:** send the key in `X-Admin-Key`.

The examples below target the local server. Replace `http://localhost:8086`
with `https://cyberneticsleaderboard.oysteinmb.no` to administer the hosted
leaderboard.

```powershell
# List players
Invoke-RestMethod http://localhost:8086/api/admin/players `
  -Headers @{ "X-Admin-Key" = "a-long-random-secret" }

# Rename a player
Invoke-RestMethod -Method Patch http://localhost:8086/api/admin/players/PLAYER_ID `
  -Headers @{ "X-Admin-Key" = "a-long-random-secret" } `
  -ContentType "application/json" -Body '{"name":"New Name"}'

# Delete a player and all of their leaderboard XP
Invoke-RestMethod -Method Delete http://localhost:8086/api/admin/players/PLAYER_ID `
  -Headers @{ "X-Admin-Key" = "a-long-random-secret" }
```

The admin key is never stored in the app; the input field is local to the tab.

## What the server stores

Only leaderboard data:

- player nickname, token hashes, recovery-code hash, title, avatar, banner,
  frame, badge showcase, streak
- XP events (type, lecture, XP, quiz correctness, timestamp)
- earned badge IDs

It does **not** store your SRS schedule, card progress, quiz answers, or oral
answers. Those remain in the browser's `localStorage`.

**Trust model:** the server trusts the XP values submitted by the client. It
validates payload shape, sanitizes nicknames, deduplicates event IDs, limits
batch size, and rate-limits requests — but it does not recompute or verify
scores. This is an honor-system board for a class or group. A player who edits
their browser storage can inflate their score. If you later want server-side
caps or verification, the event log already supports adding it.

## Leaderboard rules

- **All-time XP** — sum of every accepted XP event.
- **This week** — events with a timestamp in the current Monday–Sunday week
  (server timezone). Offline events use the time they were earned.
- **Per lecture** — filters XP to events tagged `L1`…`L8`.
- **Accuracy** — quiz accuracy over a moving window of the **last 100 answered
  quiz questions**, with a minimum of **20 answers** in that window to qualify.
- **Streak** — current streak, then best streak, then XP.
- Hiding a player removes them from all boards but keeps their XP.

## API summary

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health and connection test |
| `POST` | `/api/players` | Register `{name}` → player, token, recovery code |
| `POST` | `/api/claim` | Restore with `{name, recoveryCode}` |
| `POST` | `/api/events` | Submit `{events, profile}` with a bearer token |
| `GET` | `/api/me` | Your profile, totals, rank |
| `PATCH` | `/api/me` | Change name, title, avatar, streak, badges, hidden |
| `DELETE` | `/api/me` | Delete your leaderboard profile |
| `GET` | `/api/leaderboard` | `window=all\|week`, `board=xp\|accuracy\|streak`, `lecture=L1…` |
| `GET` | `/api/players/:id` | Public profile |
| `GET/PATCH/DELETE` | `/api/admin/players…` | Admin tools (`X-Admin-Key`) |

Event IDs are unique per player, so offline retries are safe and never
double-count.

## Backup and reset

**Backup** (stop the server first, or use SQLite's backup tooling):

```powershell
Copy-Item server\data\trainer.db "trainer-backup-$(Get-Date -Format yyyyMMdd).db"
```

The database may also have `trainer.db-wal` and `trainer.db-shm` files while
the server is running. Copy them together or stop the server first.

**Reset the leaderboard:** stop the server, delete `server/data/trainer.db`
(and the `-wal`/`-shm` files), then start it again. This removes all players
and XP. Local study progress in the browser is not touched.

**Reset local study progress:** use **Progress → Reset all progress** in the
app. That does not delete the server profile; use **Arena → Delete leaderboard
profile** for that.

## Running continuously

For a machine that is always on, run the server as a service:

- **Windows:** Task Scheduler (start at login) or [NSSM](https://nssm.cc/).
- **Linux:** a small `systemd` unit running `node /path/to/server/server.js`.
- **Docker:** any `node:22` image works; mount `server/data/` as a volume.

Keep `ADMIN_KEY` in the service environment, not in a checked-in file.

## Tests

```powershell
node --test server/test
```

The tests cover registration, duplicate names, recovery-code rotation, event
idempotency, all-time/weekly/lecture boards, accuracy qualification, streak
ordering, admin authorization, CORS and validation. They use an in-memory
database and do not touch `server/data/trainer.db`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `EADDRINUSE` | Another process is using 8086. Change `PORT` or stop the other process. |
| App says “App not built yet” | Run `python trainer/build.py` from the project root. |
| Other devices cannot connect | Check the IP, bind `HOST=0.0.0.0`, and allow TCP 8086 through the firewall. |
| “Could not reach the server” in the app | Check the server URL in Settings, the port, and whether the server is running. |
| “That nickname is already taken” | Names are case-insensitive and unique. Pick another or restore the existing profile. |
| Session expired | Another device restored the profile. Use the current recovery code to restore it here. |
| Admin tools show “Admin access is disabled” | Restart the server with `ADMIN_KEY` set. |
| `node:sqlite` not found | Use Node 24 or newer. On older 22.x, try `node --experimental-sqlite server/server.js`. |
| Weekly board looks off by a few hours | Set `TZ`, e.g. `$env:TZ="Europe/Oslo"`, before starting the server. |
