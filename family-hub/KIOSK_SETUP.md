# Kiosk setup

## 1. Pair the display
1. On a phone or computer: Settings → Displays & devices → **Pair a display**. Name it and pick a layout. An 8-character code appears and is valid for 15 minutes.
2. On the display, open `<your Family Hub URL>/pair` and enter the code. The display signs in with its own credentials and opens the full-screen dashboard (`/display`).
3. Use a separate browser profile on the display, not one where a person is signed in.

## 2. Configure it (Settings → Displays → Settings)
- **Layout:** pick any dashboard layout.
- **Profiles:** allow family members to switch to their own profile, and set the highest role allowed on this screen. Adults need a PIN (set under Family → Set PIN). The display returns to the shared view after 3 minutes idle.
- **Screensaver:** a clock appears after N idle minutes. It can optionally list today's events. Private events never show because the display has no profile.
- **Dim / screen-off windows**, dim level, keep awake (Screen Wake Lock API), burn-in drift.
- **Reload screen:** forces the display to reload within a minute (via heartbeat).
- **Revoke:** signs the display out immediately. It must be paired again.

## Morning briefing
Set *Show at* under Morning briefing in the display's settings. The display opens the briefing once a day at that time (or within the next 10 minutes if it was asleep or reloading) and can read it aloud.

## Intercom on a display
Each display is an intercom room. For calls it needs a microphone and speaker, and the browser must allow microphone access for the Family Hub site. In Fully Kiosk Browser, enable *Web Content Settings → Enable Microphone Access* and *Autoplay Audio*. In Chrome kiosk mode, start with `--autoplay-policy=no-user-gesture-required` and grant the microphone once. Read-aloud uses the device's own text-to-speech voices.

## 3. Lock the device to Family Hub
- **Android:** install the PWA ("Add to Home screen"). Then use screen pinning (Settings → Security → App pinning) or a kiosk launcher. Disable sleep or set it to "never" while charging.
- **iPad:** Settings → Accessibility → Guided Access → On. Open Family Hub and triple-click to start. Set Auto-Lock to Never.
- **Raspberry Pi / Linux:**
  ```bash
  chromium --kiosk --noerrdialogs --disable-session-crashed-bubble --incognito=false \
           --app=https://your-host/display
  ```
  Start it from the desktop session's autostart. Disable screen blanking (`xset s off; xset -dpms`), or let Family Hub's screen-off window handle nights.
- **Windows:** Assigned Access (kiosk mode) with Edge, pointed at `/display`.

The browser's own full-screen mode can always be exited with Esc. Real lock-down comes from the OS kiosk features above.

## Troubleshooting
- **"Never connected" or "Offline" in Settings:** the display isn't sending heartbeats. Check its network, and that the page is `/display`.
- **Sent to the pair screen:** the display was revoked. Pair it again.
- **Screen sleeps anyway:** the OS power settings override the wake lock. Set display sleep to "never".
