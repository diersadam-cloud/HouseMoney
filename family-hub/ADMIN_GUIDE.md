# Administrator guide

## First run
The onboarding wizard walks through the household name and time zone, location (for weather), family members, look, and a review. Afterwards, Settings shows a **setup checklist**.

## Settings map
| Page | What you do there |
|---|---|
| Household & look | Name, time zone, units, location, accent/background colors, dark mode schedule, 24-hour clock, week start, font size, quiet hours |
| Calendars | Create shared/personal calendars, set visibility, show/hide on dashboards, delete |
| Dashboards | Create, copy and rename layouts; set the default; *Edit widgets* opens the drag-and-drop editor |
| Device management | Pair displays, rooms, live status (battery, volume, brightness, versions, last sync), remote controls (volume, mute, brightness, wake, test sound, speak), settings for all devices or one, layouts, kiosk and intercom options, reload, revoke |
| Permissions | Change what Adults/Teens/Children/Guests/Displays can do per area (owner and admins always have full access) |
| System & server | Server health, services, local DNS and time, disks, backups, tablets online/offline, application errors (refreshes every 30 s) |
| Integrations & health | Home Assistant status and check now, import an .ics calendar file; see the last real health check for each service |
| Background jobs | Recent worker jobs, failures and errors; retry dead jobs |
| Audit log | Who changed members, roles, permissions, devices and integrations, and when |
| Your data | Export everything as JSON |

## People
- **Roles:** Owner (one; full control; ownership transfer exists as the `transfer_ownership` database function, with a UI planned), Administrator, Adult, Teen, Child, Guest. Pets are profiles without logins.
- **Invite** someone to log in with a link (valid 7 days). Only the owner can invite administrators.
- **PINs:** every adult should set one, because shared displays require it. After 5 wrong attempts, the profile is locked for 5 minutes.
- **Removing** a member deactivates their profile. Their history stays.

## Device management
Only owners and administrators see **Settings → Device management**. Each device card shows what the device itself reported. Anything it can't report says "Not reported", and **Control** lists exactly which features it supports. Commands show their real result: "done" (with the volume the device actually reached), "unsupported" (with the reason) or "failed". **Settings for all devices** sets the household defaults. In a device's **Control** window you can give it its own settings, or tick "Use the household default" per section. **Apply these settings to all devices** makes one device's settings everyone's.

A device in a normal browser can speak and keep its screen on, but it can't change the tablet's volume or brightness. That needs the Family Hub Android app (KIOSK_SETUP.md).

## Chores and rewards
By default adults can create chores and approve them, teens and children can mark their own chores done and ask for rewards, and guests can't see chores. Change this under Permissions → "Chores & rewards". A wall display without a profile can mark chores done for the person they belong to; those always go through approval if the chore needs it.

## Smart home
Connect Home Assistant from **Smart home → Set up** (see INTEGRATIONS.md). Choose only the devices the family needs. Locks and covers start as adults only; children and displays without an adult profile never see those. To let a display control devices, keep the Displays role's Smart home permission at *edit* (the default) in Permissions. Every control is in the Audit log.

## Intercom
Every paired display is an intercom room unless you turn it off (Displays → Settings → Intercom). *Allow adults to drop in* is off by default. Turn it on only for rooms where everyone in the home is comfortable with it. Each call and drop in is recorded in the audit log. Calls are peer-to-peer audio and never pass through a third-party service. Outside the home network you need a STUN/TURN relay; see INTEGRATIONS.md.

## Running the worker
Reminders, weather, tablet checks and backups-in-the-dashboard need the worker (the Docker `worker` service; `pnpm worker:run` in development). Its last run is shown on System & server. If reminders stop arriving, check Background jobs. An empty list means the worker isn't running.

## When something breaks
- **Integration shows "Reconnect needed":** the person who connected it clicks *Reconnect*.
- **Integration shows "Error":** read the message on the card and in Integrations & health. The worker retries with backoff, and a job that keeps failing appears as *dead* in Background jobs, where you can retry it.
- **Weather "unavailable":** Home Assistant isn't connected or has no `weather.*` entity.
- **Someone forgot their password:** Family → Reset password (admins; only the owner can reset another admin). There is no email reset on the home network.
- **Display offline:** see KIOSK_SETUP.md → Troubleshooting.
