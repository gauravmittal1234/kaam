# Plan 09a: fixes for review 08

Source: `docs/reviews/08-assistant-staff-waitlist.md` (0 high, 5 medium, 8 low). Each finding is
reproduced with a failing test before any change. Finding 5 belongs to `lane/fix7`.

| Step | Findings | Where | Test first |
| --- | --- | --- | --- |
| 1 | 1, 6, 13 | `outreach/drafts.ts`, `tracker.ts`, `OutreachViews.tsx`, `app/actions/outreach.ts`, `assistant/tools.ts` | approve with an old recipient; save in both orders at once |
| 2 | 2 | `matching/*`, `assistant/tools.ts`, migrations `20261227_0800`, `0801` | two people who differ only in pay, every reading tool |
| 3 | 3, 4 | `assistant/outside-text.ts`, `tools.ts` | contact details across a cut; nothing from a held-back reply |
| 4 | 7, 8 | `assistant/clients.ts` | 70 unknown callers and 200 reads at once |
| 5 | 11 | `groups/staff.ts`, `safety*.ts`, `ports/notify.ts`, `adapters/notify/webhook.ts` | five presses at once; a send that fails or never answers |
| 6 | 9, 10, 12 | `waitlist/*`, its pages, `staff/*`, migration `20261227_0802` | leave while joining is full; details on the page; one log row |
