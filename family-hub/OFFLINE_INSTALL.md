# Family Hub — offline installation (isolated home network)

Family Hub runs entirely on one small server on a private wireless network with **no internet connection at any time**. This guide covers everything from an empty mini PC to wall tablets showing the family dashboard, plus backups, updates and the acceptance tests that prove it all works with the internet unplugged.

```
 [wall tablets, phones]  ──Wi-Fi──  [dedicated router, WAN port unplugged]  ──Ethernet──  [Intel N150 mini PC, Ubuntu Server LTS]
                                                                                            Docker Compose:
                                                                                              gateway (Caddy, HTTPS :443, :80)
                                                                                              app, worker (Family Hub)
                                                                                              db (Postgres), auth, rest, realtime, storage (Supabase)
                                                                                              dns (dnsmasq :53), ntp (chrony :123)
                                                                                              backup (encrypted, to USB drive)
```

Everything a browser loads comes from `https://familyhub.home.arpa` (the name is reserved for home networks by RFC 8375). See OFFLINE_AUDIT.md for every external dependency that was removed or replaced.

## 1. What you need

| Item | Notes |
|---|---|
| Mini PC (Intel N150, 8–16 GB RAM, 256 GB+ SSD) | BIOS option *Restore on AC power loss → Power On* is required for automatic recovery after outages. |
| Dedicated Wi-Fi router | WAN/Internet port stays **unplugged**. Needs DHCP reservations; ideally lets you set the DNS server (and NTP server) handed out by DHCP. |
| USB drive for backups | ext4, at least 2× the expected data size. Stays plugged into the server. |
| A second USB stick | Holds the **backup private key**, the **CA private key** and the release public key. Kept in a drawer, not in the server. |
| Wall tablets (e.g. onn.) | Android 9+. **Fully Kiosk Browser** with a PLUS license (needed for its JavaScript Interface and Remote Admin). |
| A "build" computer with internet | Only for preparing the install media and future updates. Never connected to the home network. |

## 2. Prepare the install media (on the build computer, with internet)

1. **Ubuntu Server 24.04 LTS** ISO → write to a USB stick.
2. **Docker Engine offline packages** for that Ubuntu release and the server's CPU (amd64), from `https://download.docker.com/linux/ubuntu/dists/noble/pool/stable/amd64/`: `containerd.io`, `docker-ce`, `docker-ce-cli`, `docker-buildx-plugin`, `docker-compose-plugin` (`.deb` files of matching versions). Also `rsync` and its dependencies if your Ubuntu image lacks it (it normally has it).
3. **Release signing key** (once, keep it safe on the build computer):
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/familyhub_release -C familyhub-release
   ```
   Create `allowed_signers` for the server:
   ```bash
   echo "familyhub-release $(cat ~/.ssh/familyhub_release.pub)" > allowed_signers
   ```
4. **Family Hub bundle** (builds every image and saves them with the deployment files, then signs the checksums):
   ```bash
   deploy/offline/scripts/build-bundle.sh 2026.12.1 ~/.ssh/familyhub_release
   ```
   Output: `dist/familyhub-2026.12.1.tar`.
5. **Fully Kiosk Browser APK** for the tablets (from fully-kiosk.com) and your PLUS license key. Fully activates licenses online, so activate each tablet **before** it joins the isolated network (or use Fully's offline activation, if your license offers it).
6. Copy to a USB drive: the Docker `.deb` files, the bundle `.tar`, `allowed_signers`, the Fully APK.

## 3. Router

1. Leave the WAN/Internet port unplugged. Set a strong WPA2/WPA3 password for the household Wi-Fi.
2. Pick the LAN subnet, e.g. `192.168.50.0/24`. Give the server a fixed address (DHCP reservation or static), e.g. `192.168.50.10`.
3. DHCP options: **DNS server = 192.168.50.10** and, if the router offers it, **NTP server (option 42) = 192.168.50.10**.
   If the router can't change the DNS server, add `familyhub.home.arpa → 192.168.50.10` as a local host entry on the router instead.
4. Optional: reserve addresses for each tablet (handy for Fully Remote Admin).

## 4. Server: operating system

1. Install Ubuntu Server with the network cable **unplugged** (choose *Continue without network*; no mirror, no updates, no snaps). Enable OpenSSH if you want to administer it from a laptop on the home Wi-Fi.
2. BIOS: *Restore on AC power loss = Power On*. Disable sleep.
3. Network (`/etc/netplan/01-familyhub.yaml`), then `sudo netplan apply`:
   ```yaml
   network:
     version: 2
     ethernets:
       enp1s0:                     # your interface name: `ip link`
         addresses: [192.168.50.10/24]
         nameservers: { addresses: [127.0.0.1] }
   ```
   (No gateway route: there is nowhere to route to.)
4. Clock: the server's battery-backed clock is the household's time source. Turn off the internet time client and set the time once, accurately:
   ```bash
   sudo timedatectl set-ntp false
   sudo timedatectl set-timezone America/New_York
   sudo timedatectl set-time "2026-12-11 09:30:00"
   sudo hwclock --systohc
   ```
   Check it against a phone every few months; correct it the same way.
5. Docker from the USB drive:
   ```bash
   sudo dpkg -i /media/usb/*.deb
   sudo systemctl enable --now docker
   ```
6. Backup drive (ext4, labelled `FAMILYHUB-BACKUP`), mounted by label so it survives reboots, with `nofail` so the server still boots without it:
   ```bash
   sudo mkdir -p /mnt/familyhub-backup
   echo 'LABEL=FAMILYHUB-BACKUP /mnt/familyhub-backup ext4 defaults,nofail,x-systemd.device-timeout=10s 0 2' | sudo tee -a /etc/fstab
   sudo mount -a
   sudo touch /mnt/familyhub-backup/.familyhub-backup-target
   ```
   The marker file tells Family Hub the real drive is mounted. Without it, backups refuse to run (and say so on the dashboard) instead of silently filling the system disk.

## 5. Install Family Hub

```bash
sudo mkdir -p /opt/familyhub
cd /media/usb
tar -xf familyhub-2026.12.1.tar --strip-components=2 familyhub-2026.12.1/deploy/scripts/install.sh   # extract the installer
sudo ./install.sh familyhub-2026.12.1.tar --allowed-signers allowed_signers
```
The installer checks the bundle's **signature** and every file's **SHA-256** before doing anything, then loads the images and copies the deployment files to `/opt/familyhub`. On the first install it stops and asks you to configure:

```bash
sudo /opt/familyhub/scripts/setup.sh --ip 192.168.50.10 --subnet 192.168.50.0/24 --tz America/New_York
sudo /opt/familyhub/scripts/backup-key.sh
```
- `setup.sh` generates every secret (database password, JWT secret and API keys, encryption key) into `/opt/familyhub/.env` (mode 600), creates the **household certificate authority** and the server's HTTPS certificate (`ca/`, `certs/`), and the data folders under `/srv/familyhub/data`.
- `backup-key.sh` prints the **backup private key once**. Write it to the key USB stick (`familyhub-backup-key.txt`) and on paper. The server only keeps the public key; it can't read its own backups. Without the private key, backups can't be restored.
- Move `/opt/familyhub/ca/ca.key` to the key USB stick too. It's only needed to renew the server certificate (every 2 years: `scripts/make-certs.sh familyhub.home.arpa 192.168.50.10`).

Then run the installer again to start everything:
```bash
sudo ./install.sh familyhub-2026.12.1.tar
```
It starts the stack, waits until the app is healthy, and installs `familyhub.service` so the stack starts at every boot.

## 6. Trust the household certificate on each device

Every phone, laptop and tablet needs the household CA once, so `https://familyhub.home.arpa` shows a padlock and not a warning.

1. On the device, join the household Wi-Fi and open **http://familyhub.home.arpa/ca.crt** (plain HTTP; this is the only page served without HTTPS).
2. Install it as a CA certificate:
   - **Android**: Settings → Security → Encryption & credentials → Install a certificate → **CA certificate** → pick the downloaded file.
   - **iPhone/iPad**: open the downloaded profile in Settings → *Profile Downloaded* → Install; then Settings → General → About → Certificate Trust Settings → turn on *Family Hub Home CA*.
   - **Windows**: double-click → Install Certificate → Local Machine → *Trusted Root Certification Authorities*. **macOS**: Keychain Access → System → import → *Always Trust*.
3. Open **https://familyhub.home.arpa**. Create the owner account on the first visit (there's no email; accounts work immediately), then invite the rest of the family from *Family*.

> **Check on each tablet model:** Android apps decide whether their WebView trusts user-installed CAs. Chrome does. Fully Kiosk's documentation doesn't say. If Fully shows a certificate error after you installed the CA, use Fully's `installUserCa` command on provisioned devices, or the Family Hub Android app (which trusts the household CA). Don't switch on Fully's *Ignore SSL Errors* except to diagnose.

## 7. Wall tablets with Fully Kiosk Browser

On each tablet (after installing the CA):
1. Install the Fully Kiosk APK, activate PLUS (see §2.5).
2. Fully settings:
   | Setting | Value |
   |---|---|
   | Web Content → Start URL | `https://familyhub.home.arpa/pair` (after pairing it goes to `/display` by itself) |
   | Web Content → URL Whitelist | `https://familyhub.home.arpa/*` |
   | Advanced Web Settings → **Enable JavaScript Interface** | On (Family Hub uses it for volume, brightness, screen on/off, restarts, battery and speech). Safe only with the whitelist above. |
   | Web Auto Reload → **Auto Reload on Network Reconnect** | On |
   | Web Auto Reload → **Auto Reload on Internet Reconnect** | **Off** (it pings 8.8.8.8 and would never succeed) |
   | Advanced Web Settings → Restart on Unresponsiveness | e.g. 60 s |
   | Device Management → Launch on Boot | On |
   | Device Management → Keep Screen On | On (Family Hub dims and sleeps the screen on its schedule) |
   | Kiosk Mode | On, with a PIN you keep with the admin notes |
   | Remote Administration → Enable, *Remote Admin from Local Network* | On; create an **API token** (Fully 62+) or set a password |
3. Pair: in Family Hub on a phone, *Settings → Device management → Pair a display*, enter the code on the tablet.
4. Remote Admin: *Device management → Control → Fully Kiosk Remote Admin*, enter `http://<tablet IP>:2323` and the token. From then on the server can wake, sleep, reload, restart Fully and (on rooted, provisioned tablets only) reboot the tablet even if the page has frozen, and the System page shows whether each tablet answers.
5. Tablet time: if the router can't hand out the NTP server, set it once with ADB: `adb shell settings put global ntp_server 192.168.50.10`. Either way, Family Hub measures each tablet's clock against the server at every heartbeat and shows the corrected time on screen; *System & server* lists any tablet that is off.

## 8. Home Assistant (optional, local)

Run Home Assistant on the same LAN (or as an extra container on the mini PC). In Family Hub: *Smart home → Set up*, address like `http://192.168.50.20:8123` and a long-lived token. Weather on the dashboard comes from a Home Assistant `weather.*` entity, so use a local weather source there (e.g. a personal weather station integration). Cloud weather integrations can't work offline.

## 9. Daily operation

- **Administrator dashboard**: *Settings → System & server*. It shows the server's load, memory, disks (server data and backup drive), every service, local DNS and time-server checks, the background worker, backups, each tablet (online, battery, screen, address, clock, Fully reachability) and application errors from the server, browsers, tablets and the worker. It refreshes every 30 seconds.
- **Reminders and schedules** run in the worker from jobs stored in Postgres, so they survive restarts. Notifications appear in the bell (live) and as spoken announcements on tablets. There are no phone push notifications: those need Google's and Apple's servers.
- **Power cuts**: the mini PC powers on by itself (BIOS), Docker starts at boot, every container restarts (`restart: unless-stopped`), and `familyhub.service` brings the whole stack up. Postgres recovers from its write-ahead log. Tablets reconnect (Fully *Reload on Network Reconnect*) and replay anything done offline.

## 10. Backups and restore

- Every night at 02:30 (`BACKUP_TIME`), the backup container dumps the database, archives stored files (photos, documents), encrypts both with the backup public key (`age`) and writes `familyhub-<date>-scheduled.tar.age` plus a `.sha256` to the USB drive. It keeps the newest 14 (`BACKUP_KEEP`). Each run is recorded on the dashboard with its size and a verification result (the file is re-read and its checksum compared).
- Backup now: `cd /opt/familyhub && sudo docker compose --env-file .env run --rm backup now manual`.
- Off-site copy: occasionally swap in a second USB drive (with its own marker file) and keep the other one elsewhere.
- **Restore** (same Family Hub version), with the key USB stick inserted:
  ```bash
  sudo /opt/familyhub/scripts/restore.sh /mnt/familyhub-backup/familyhub-20261211-023000-scheduled.tar.age /media/keys/familyhub-backup-key.txt
  ```
  It asks you to type `RESTORE`, stops the app, replaces all data with the backup, and starts it again.
- **New server**: install the same version (§5), then restore.
- Test a restore every few months on a spare machine.

## 11. Updates (offline)

1. On the build computer: `git pull`, then `deploy/offline/scripts/build-bundle.sh <new version> ~/.ssh/familyhub_release`.
2. Carry the bundle on USB to the server: `sudo ./install.sh familyhub-<new version>.tar`.
3. The installer verifies the signature and checksums, takes a **pre-update backup** (it stops if the backup fails), loads the new images, starts them, applies database migrations, and waits for health. If the new version doesn't become healthy, it switches back to the previous images and tells you how to restore the pre-update backup if migrations had already run.

Never install a bundle whose signature check fails.

## 12. Acceptance tests: prove it works with no internet

### Automated (on the build computer or any Linux machine with Docker)
```bash
pnpm install
# build the images tagged :test (same Dockerfiles as the bundle)
docker build --target app -t familyhub/app:test . && docker build --target worker -t familyhub/worker:test .
for x in dns ntp backup; do docker build -t familyhub/$x:test deploy/offline/$x; done
tests/offline/run.sh
```
`run.sh` installs the stack with the real scripts (`setup.sh`, certificates, backup key, marked backup drive) into a scratch folder, **seals every Docker network** (no route anywhere: not to the internet, not to a proxy, not to the host's network), and then:

| # | Test | Proves |
|---|---|---|
| 1 | `check-isolation.sh`: app, worker, gateway and backup try `https://example.com`, `1.1.1.1:443` and DNS for `example.com` | There is no internet path. Every probe must fail. |
| 2 | HTTPS with the household CA (and rejection without it), `/ca.crt` over HTTP, HTTP→HTTPS redirect | Trusted local HTTPS |
| 3 | Local DNS answers `familyhub.home.arpa`; other names fail fast | Local DNS, no upstream |
| 4 | SNTP query to the time server: stratum 8, correct time | Local time synchronisation |
| 5 | Browser: sign up (no email), onboarding, fonts loaded, list, tablet pairing, **live update over the local WebSocket**, photo upload to local storage, a reminder created by the worker, administrator dashboard all green. Every request the browsers make is recorded and must go to `familyhub.home.arpa` only. | Core functionality, no CDN/analytics/cloud requests |
| 6 | Encrypted backup to the drive, contents unreadable without the key, restore brings deleted data back; missing drive marker → backup refused and reported | Encrypted backups to external storage |
| 7 | **Simulated power cut**: SIGKILL to every container and to Docker itself, then Docker started as at boot; the stack comes back by itself and the household's data is intact | Automatic recovery |

The run ends with `ALL OFFLINE ACCEPTANCE TESTS PASSED`.

### On site, after physically unplugging the internet
With the router's WAN port unplugged (as always), on a phone joined to the household Wi-Fi:

| Step | Expected |
|---|---|
| Open `https://familyhub.home.arpa` | Padlock, no warning; sign-in page loads quickly with its fonts and icons |
| *Settings → System & server* | Every service **OK**, Local DNS and Time server **OK**, worker *last ran just now*, disks show free space, last backup listed |
| Add an item to a list on the phone | It appears on the wall tablet within seconds, without touching it |
| Device management → Control → *Set volume 40* and *Screen off*, then *Wake screen* | The tablet obeys; the command shows **done**; volume reported back |
| Device management → Fully Remote Admin → *Check now* | **Reachable**, with battery and model |
| Calendar: an event 10 minutes from now with a 5-minute reminder | The reminder appears in the bell at the right time |
| Intercom → Announce to the kitchen | Spoken on the tablet |
| Photos → add a photo | Shows on the tablet's photo frame screensaver |
| `sudo docker compose --env-file .env run --rm backup now manual` | Dashboard shows a new verified backup |
| Unplug the mini PC for 10 seconds, plug it back in | Within a few minutes the tablets show the dashboard again, nothing lost |
| On a laptop on the Wi-Fi, try `https://example.com` | Fails (no internet), while Family Hub keeps working |

## 13. Troubleshooting

| Symptom | Check |
|---|---|
| Certificate warning | The device hasn't installed `ca.crt` (§6), or you opened the IP address instead of `familyhub.home.arpa`. |
| `familyhub.home.arpa` not found | The device's DNS server isn't 192.168.50.10 (router DHCP), or `docker compose ps dns` isn't running. |
| Tablet clock wrong | Router NTP option or ADB `ntp_server` (§7.5). Family Hub's own screens are corrected anyway. |
| Backup "drive not connected" | Mount the drive (`sudo mount -a`) and check the marker file exists. |
| Tablet volume/brightness buttons disabled | Fully's *Enable JavaScript Interface* is off, or the URL whitelist doesn't match. |
| Logs | `cd /opt/familyhub && sudo docker compose --env-file .env logs --tail 100 app worker gateway` |
