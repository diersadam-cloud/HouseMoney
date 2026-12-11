# Hardware for wall displays

Any device with a modern browser works. These recommendations come from the kiosk features (wake lock, full screen, PWA) rather than from benchmarking specific models.

| Option | Notes |
|---|---|
| Android tablet (10–15", recent Chrome) | Best balance. Install as a PWA, use a kiosk/launcher app, and keep it on power. |
| iPad (iPadOS 16.4+) | Use Guided Access to lock to the app. Wake lock is supported in Safari 16.4+. |
| Mini PC or Raspberry Pi 4/5 with a monitor | Chromium in `--kiosk` mode (see KIOSK_SETUP.md). Good for large or portrait screens. |
| Touch monitor (21–27") | Pair with a mini PC. Touch targets are at least 44 px, sized for wall use. |

Practical tips:
- Mount at eye level near the kitchen or entryway. Hide cables.
- Prefer portrait for tall layouts. Create a *portrait* layout in Settings → Dashboards.
- OLED screens: keep burn-in drift on, set a night *screen off* window and use the screensaver.
- Use Wi-Fi with a stable signal. The display shows an offline banner and keeps the last data when the connection drops.
- Power: avoid batteries in permanent installs; use the vendor's "battery protection" or charge-limit setting if there is one.

## Home server
An Intel N150 mini PC (8–16 GB RAM, 256 GB+ SSD) running Ubuntu Server LTS and Docker, wired to a dedicated Wi-Fi router whose WAN port stays unplugged, plus a USB drive for backups. Set the BIOS to power on after a power cut. Full steps: OFFLINE_INSTALL.md.

## Android tablets (e.g. onn.)
Install the Family Hub Android app for remote volume, brightness, wake, spoken announcements and kiosk mode (KIOSK_SETUP.md → Android app). For a dedicated wall tablet, set it up as Device Owner right after a factory reset, keep it on a charger, and pair any Bluetooth speaker in Android settings first.
