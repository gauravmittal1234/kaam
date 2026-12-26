# Phase 9: Staff desk and website waitlist

Decisions 260 to 279. Research: `research_notes/Technical feasibility/lead_capture_privacy_terms.md`.

## A. Staff desk

| Part | Where |
|---|---|
| Who is staff | tables `staff_members`, `staff_sessions`; `src/lib/auth/staff.ts`: `addStaff`, `removeStaff`, `listStaff`, `createStaffSession`, `getSessionStaff`; `npm run staff` |
| Signing in | `/sign-in`, same code. `verifySignInCode` answers `{ kind: 'account' }` or `{ kind: 'staff' }`; a staff address never gets a user row, and a user's address cannot be made staff |
| Guard | `src/lib/auth/staff-request.ts`: `requireStaff()` (404 for everyone else, read from the database on every request); `proxy.ts` sends `/staff` without a staff cookie to the ordinary not-found page |
| Record | `staff_actions`: a row is written before the work and closed with its outcome; `runStaffAction` in `src/modules/staff` |
| Alerts | `StaffQueue` (key, label, clocks). Each module exports its own queue and registers it in its `jobs.ts`; `src/modules/staff` imports no other module. `staff_alerts` remembers what was said |
| Screens | `src/app/(staff)/staff`: overview, companies, groups, group report, insiders, waitlist, log. Actions in `src/app/(staff)/actions.ts` |

Tests: `staff.test.ts` (grant, refuse, re-grant, sessions, removal), sign-in as staff, `alerts.test.ts` (batching, reminder, late, nobody to tell, failed send), `actions` log, `desk.test.ts` (every action and page helper against signed-out, candidate, hiring, removed staff), walls narrowed for insiders and groups, Playwright at 1440 and 375.

## B. Waitlist

| Part | Where |
|---|---|
| Storage | `waitlist_entries` (one per address), `waitlist_requests` (keyed hashes for the limits, two days) |
| Service | `src/modules/waitlist`: `joinWaitlist`, `sendWaitlistMail` (worker), `readConfirmLink`, `confirmEntry`, `askToLeave`, `readLeaveLink`, `leaveWaitlist`, `runWaitlistUpkeep`, staff: `listWaitlist`, `exportWaitlist`, `deleteWaitlistEntry` |
| Notice | `src/modules/waitlist/notice.json`, one source for the app and `site/build.py` |
| Web | `POST /api/waitlist`, `POST /api/waitlist/leave` (fetch and plain form); pages `/waitlist/confirm/[token]`, `/waitlist/leave/[token]`, `/waitlist/sent`, `/waitlist/problem` |
| Site | `start.html`, `leave.html`; `npm run site` builds it for this machine and serves it |

Tests: consent, same answer and same work for known and unknown addresses, limits, replay, expiry, opening a link changes nothing, deletion, CORS from another origin, size, honeypot, closed in production without a legal name; the committed site matches the notice; Playwright from the static site at both widths, with and without JavaScript.
