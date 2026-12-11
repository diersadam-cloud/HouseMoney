# Kiosk setup

## Recommended: Fully Kiosk Browser on the offline network
On the isolated home network, wall tablets run **Fully Kiosk Browser** (PLUS) pointed at `https://familyhub.home.arpa/pair`. The settings to use, the CA certificate installation, Remote Admin and tablet time are in **OFFLINE_INSTALL.md §6–7**. With Fully's JavaScript Interface on, Device management controls volume, brightness, screen on/off, restarts and reads battery, screen state and the tablet's address. With Remote Admin set up, the server can also wake, reload, restart or reboot a tablet whose page is frozen. The Family Hub Android app described below remains an alternative (it trusts the household CA and has Device Owner kiosk mode).

## 1. Pair the display
1. On a phone or computer: Settings → Displays & devices → **Pair a display**. Name it and pick a layout. An 8-character code appears and is valid for 15 minutes.
2. On the display, open `<your Family Hub URL>/pair` and enter the code. The display signs in with its own credentials and opens the full-screen dashboard (`/display`).
3. Use a separate browser profile on the display, not one where a person is signed in.

## 2. Configure it (Settings → Device management)
- **Layout:** pick any dashboard layout.
- **Profiles:** allow family members to switch to their own profile, and set the highest role allowed on this screen. Adults need a PIN (set under Family → Set PIN). The display returns to the shared view after 3 minutes idle.
- **Voice:** the **Voice** button takes typed commands; in the Family Hub Android app also push-to-talk, with Android's recognizer forced to on-device mode (install the offline speech pack for your language). Browser speech recognition is not used because it sends audio to an online service.
- **Screensaver (clock or photo frame):** a clock appears after N idle minutes. It can optionally list today's events. Private events never show because the display has no profile. With **Photo frame** ticked, it shows family photos marked *On the photo frame* instead (shuffled per display and day, with a small clock and captions); if no photo loads, for example offline, it falls back to the clock.
- **Dim / screen-off windows**, dim level, keep awake (Screen Wake Lock API), burn-in drift.
- **Reload screen:** forces the display to reload within a minute (via heartbeat).
- **Revoke:** signs the display out immediately. It must be paired again.

## Morning briefing
Set *Show at* under Morning briefing in the display's settings. The display opens the briefing once a day at that time (or within the next 10 minutes if it was asleep or reloading) and can read it aloud.

## Intercom on a display
Each display is an intercom room. For calls it needs a microphone and speaker, and the browser must allow microphone access for the Family Hub site. In Fully Kiosk Browser, enable *Web Content Settings → Enable Microphone Access* and *Autoplay Audio*. In Chrome kiosk mode, start with `--autoplay-policy=no-user-gesture-required` and grant the microphone once. Read-aloud uses the device's own text-to-speech voices.

## 3. Lock the device to Family Hub
- **Android (recommended): the Family Hub Android app.** See *Android app* below. It adds remote volume, brightness, wake, spoken announcements with volume restore, Bluetooth speaker status and real kiosk mode.
- **Android without the app:** install the PWA ("Add to Home screen"). Then use screen pinning (Settings → Security → App pinning) or a kiosk launcher. Disable sleep or set it to "never" while charging.
- **iPad:** Settings → Accessibility → Guided Access → On. Open Family Hub and triple-click to start. Set Auto-Lock to Never.
- **Raspberry Pi / Linux:**
  ```bash
  chromium --kiosk --noerrdialogs --disable-session-crashed-bubble --incognito=false \
           --app=https://your-host/display
  ```
  Start it from the desktop session's autostart. Disable screen blanking (`xset s off; xset -dpms`), or let Family Hub's screen-off window handle nights.
- **Windows:** Assigned Access (kiosk mode) with Edge, pointed at `/display`.

The browser's own full-screen mode can always be exited with Esc. Real lock-down comes from the OS kiosk features above.

## Android app (onn. and other Android tablets)

### Build and install
1. Set the address of your Family Hub server and build the app on a computer with Node 22 and JDK 21:
   ```bash
   CAP_SERVER_URL=https://hub.example.com pnpm android:build
   ```
   The APK is `android/app/build/outputs/apk/debug/app-debug.apk`. CI builds the same APK on every push (artifact `family-hub-debug-apk`). A debug build is fine for your own tablets. Signing a release build is only needed for app stores, which this doesn't use.
2. Copy the APK to the tablet and open it (allow "install unknown apps" for your file manager once), or use `adb install app-debug.apk`.
3. Open Family Hub on the tablet and pair it with a code from Settings → Device management, as for any display.

### What works on which tablet
The app reports what the tablet can do, and **Settings → Device management → Control** marks the rest as not supported. Not every onn. model supports everything:

| Feature | Without Device Owner | With Device Owner |
|---|---|---|
| Remote volume 0–100 %, mute, min/max limits, day/night levels, schedules, restore after restart | Yes | Yes |
| Hold the volume against the hardware buttons | Yes: any change is set back within about a second | Yes. In kiosk mode the volume keys do nothing at all |
| Brightness, night brightness | Inside the app always; system-wide if you allow *Modify system settings* for Family Hub | Yes, system-wide |
| Lock brightness | No | Yes (Android 9+) |
| Wake the screen, keep it on | Yes | Yes, plus "stay on while charging" |
| Spoken announcements, voices, speed, temporary volume and restore | Yes (needs a text-to-speech engine, e.g. Speech Services by Google) | Yes |
| Battery, volume, brightness, audio output and Bluetooth speakers reported | Yes | Yes |
| Kiosk mode | Screen pinning: Android asks once, and someone who knows the gesture (Back + Overview) can leave | Full lock: no notification shade, no Settings, no installs, home button returns to Family Hub |
| Start after a restart | No (Android doesn't allow it) | Yes |

**Why volume keys aren't blocked system-wide:** Android's system-wide "disallow volume adjustment" restriction would also block Family Hub's own remote volume control. Instead, the app holds the volume in two ways. In kiosk mode it ignores the volume keys. At all other times its volume guard puts any change back inside your allowed range.

**Bluetooth speakers:** Android won't let apps pair or connect speakers. You pair them once in Android settings, then Android reconnects them by itself and falls back to the built-in speaker when they disconnect. Family Hub shows which speaker is in use. If you set a *Preferred speaker* (Control → Speaker), administrators get a notification when the tablet has played through something else for 15 minutes.

### Device Owner (full kiosk mode)
Device Owner can only be set on a tablet with **no Google account**, which normally means right after a factory reset.
1. Factory-reset the tablet. During setup, skip adding a Google account.
2. Enable Developer options (tap *Build number* seven times) and *USB debugging*.
3. Install the APK with `adb install app-debug.apk`, then run:
   ```bash
   adb shell dpm set-device-owner app.familyhub.display/.FamilyHubAdminReceiver
   ```
4. Open Family Hub, pair it, and in Settings → Device management → Control → *Kiosk mode* turn on **Pin Family Hub**. Choose what to block.

### Leaving kiosk mode, unenrolling and emergency recovery
- **From another device:** Settings → Device management → Control → turn kiosk mode off and Save. You can also send *Exit kiosk*, which unlocks the tablet for 30 minutes.
- **At the tablet:** tap the small lock in the bottom-right corner and choose an owner or administrator. Their PIN unlocks the tablet for 30 minutes. This needs a connection to the server, and the display's "highest role" setting must allow administrators.
- **Unenroll (remove Device Owner):** after unlocking at the tablet, tap **Remove Device Owner from this tablet**. Kiosk mode and every restriction are lifted, and the tablet becomes a normal tablet without a reset.
- **Emergency (no network, app broken, PIN forgotten):** factory reset isn't blocked. Turn the tablet off, hold *Power + Volume Up* to enter recovery, and choose *Wipe data/factory reset*. The button combination varies by model; see the onn. support page. Everything on the tablet is erased; household data stays on the server.
- **From a computer (USB debugging on):** `adb shell am start -n app.familyhub.display/.MainActivity` reopens the app. Uninstalling a Device Owner app needs the unenroll step or a factory reset.

### Not yet verified on hardware
The app is built and its arithmetic is unit-tested here, but it hasn't been run on an onn. tablet yet. Before you rely on a feature, check its status in FEATURE_CHECKLIST.md.

## Troubleshooting
- **"Never connected" or "Offline" in Settings:** the display isn't sending heartbeats. Check its network, and that the page is `/display`.
- **Sent to the pair screen:** the display was revoked. Pair it again.
- **Screen sleeps anyway:** the OS power settings override the wake lock. Set display sleep to "never".
