# Administrator guide

## First run
The onboarding wizard walks through the household name and time zone, location (for weather), family members, look, and a review. Afterwards, Settings shows a **setup checklist**.

## Settings map
| Page | What you do there |
|---|---|
| Household & look | Name, time zone, units, location, accent/background colors, dark mode schedule, 24-hour clock, week start, font size, quiet hours |
| Calendars | Create shared/personal calendars, set visibility, show/hide on dashboards, delete |
| Dashboards | Create, copy and rename layouts; set the default; *Edit widgets* opens the drag-and-drop editor |
| Displays & devices | Pair displays, assign layouts, kiosk settings, remote reload, revoke |
| Permissions | Change what Adults/Teens/Children/Guests/Displays can do per area (owner and admins always have full access) |
| Integrations & health | Connect Google, add ICS feeds, sync now, disconnect; see the last real health check for each service |
| Background jobs | Recent worker jobs, failures and errors; retry dead jobs |
| Audit log | Who changed members, roles, permissions, devices and integrations, and when |
| Your data | Export everything as JSON |

## People
- **Roles:** Owner (one; full control; ownership transfer exists as the `transfer_ownership` database function, with a UI planned), Administrator, Adult, Teen, Child, Guest. Pets are profiles without logins.
- **Invite** someone to log in with a link (valid 7 days). Only the owner can invite administrators.
- **PINs:** every adult should set one, because shared displays require it. After 5 wrong attempts, the profile is locked for 5 minutes.
- **Removing** a member deactivates their profile. Their history stays.

## Running the worker
Reminders, syncs and weather need the worker (`pnpm worker:run`, the Docker `worker` service, or a cron calling `/api/worker/tick`). If reminders stop arriving, check Background jobs. An empty list means the worker isn't running.

## When something breaks
- **Integration shows "Reconnect needed":** the person who connected it clicks *Reconnect*.
- **Integration shows "Error":** read the message on the card and in Integrations & health. The worker retries with backoff, and a job that keeps failing appears as *dead* in Background jobs, where you can retry it.
- **Weather "unavailable":** the server can't reach Open-Meteo, or the location isn't set.
- **Display offline:** see KIOSK_SETUP.md → Troubleshooting.
