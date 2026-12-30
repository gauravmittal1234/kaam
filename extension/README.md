# Rolish interview notetaker (browser extension)

A Chrome and Edge extension (Manifest V3) that records an interview running in a browser tab and sends the audio to Rolish, where Google's AI writes it down. Rolish never joins the call and never posts in the chat.

The server half (upload, transcription, notes, screens) is in `app/src/modules/notetaker`, written against [`API_CONTRACT.md`](API_CONTRACT.md). The two copies of `contract.ts` must stay identical; a test in the app checks that.

This folder builds a second, separate extension too: the [side panel for jobs](#the-side-panel-for-jobs). Everything up to that heading is about the notetaker.

## Commands

```
npm install
npm run build        # unpacked extension in dist/, pointed at http://localhost:3100
npm run lint         # ESLint and Prettier
npm run typecheck
npm test             # unit tests (Vitest); Chrome APIs are faked, the server is a local mock
npm run test:e2e     # builds dist-e2e/ and loads it into headless Chromium (Playwright)
npm run mock         # the mock server by hand
```

In `app/`, `npm run test:e2e:extension` runs this extension against the real app and worker.

The Rolish address is fixed when you build: `ROLISH_ORIGIN=https://your-rolish-address npm run build`. It must be `https` (plain `http` is accepted only for `localhost` and `127.0.0.1`). The same value becomes the only host permission and the only address the extension's pages may connect to.

## Load it in Chrome or Edge

1. `npm run build`
2. Open `chrome://extensions` (or `edge://extensions`), turn on "Developer mode".
3. "Load unpacked", choose the `dist` folder. Pin the icon.

Needs Chrome or Edge 116 or later.

## How it works

| Part               | File                                                     | Job                                                                                                    |
| ------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Popup              | `src/popup.ts`                                           | Connect, consent step, start, pause, stop, delete                                                      |
| Service worker     | `src/service-worker.ts`, `src/controller.ts`             | Decides everything; keeps its state in `chrome.storage.session` because Chrome shuts it down when idle |
| Offscreen document | `src/offscreen.ts`, `src/recorder.ts`, `src/uploader.ts` | Records, keeps chunks in IndexedDB, uploads. Survives worker restarts                                  |
| Recording sign     | `src/banner.ts`                                          | A pill on the call tab with Pause and Stop. Injected only when notes start, only on that tab           |
| Contract           | `src/contract.ts`                                        | Zod schemas shared with the server                                                                     |

- Two tracks, never mixed: `tab` (the others) and `mic` (the candidate). "My voice only" records only `mic` and never asks Chrome for the tab's audio.
- Audio is cut into 30-second chunks. Each chunk is a complete WebM/Opus file, written to IndexedDB, uploaded with an idempotency key, and deleted locally the moment the server confirms it.
- Start is blocked until the candidate ticks "I have told the other participants". With "My voice only" the tick "I am wearing headphones" will do instead.
- Only the tab on which that was confirmed is recorded. Opening the window on another tab starts the step again with nothing ticked. The choice, time, mode and a hash of the notice text go to the server with the session.
- If the linked employer forbids notetakers, an extra tick is needed. If that check cannot be made, a neutral warning is shown and nothing is blocked.
- Capture starts only from the Start button. There is no schedule, no auto-start and no keyboard shortcut.

### Permissions

`tabCapture`, `offscreen`, `storage`, `activeTab`, `scripting`, and one host: the Rolish origin. No `<all_urls>`, no content scripts in the manifest, no remote code. `scripting` is there only to put the recording sign on the call tab the candidate chose; without it Manifest V3 offers no way to show an on-page sign short of running on every site. `test/manifest.test.ts` fails if this list changes.

## What is verified, and how

| Claim                                                                                                                                                            | Verified by                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| State machine: every legal move, every illegal one refused                                                                                                       | Unit tests                                                                                                                                    |
| Start is impossible without a tick, or on another tab than the confirmed one; employer override; microphone                                                      | Unit tests (gate, controller, contract) and the browser test                                                                                  |
| "My voice only" never requests tab audio                                                                                                                         | Unit tests (controller and recorder)                                                                                                          |
| Uploads: order, retry with backoff, idempotent re-send, delete on confirm, resume from disk                                                                      | Unit tests against the mock server over real HTTP, IndexedDB faked                                                                            |
| A restarted worker, a dead recorder and a restarted browser are all recovered                                                                                    | Unit tests with faked Chrome APIs                                                                                                             |
| Exact permission list, one host, CSP                                                                                                                             | Unit test on the real manifest template                                                                                                       |
| The built extension loads; popup, pairing, consent gate, keyboard use                                                                                            | Real headless Chromium (Playwright)                                                                                                           |
| A whole "my voice only" run: microphone permission page, offscreen recording, IndexedDB, upload, finish, nothing left behind, sign and badge                     | Real headless Chromium with Chromium's fake microphone, against the mock server                                                               |
| The same extension against the real app and worker: pairing with a real code, both sides of a "call" and "my voice only", notes in the app, removing the browser | Real headless Chromium, `npm run test:e2e:extension` in `app/`. Tab capture is allowed by a Chromium test switch instead of the toolbar click |
| Speech on both sides ends up as the right words on the right side                                                                                                | One run of that test on 27 Dec 2026 with computer voices and real Gemini (`LIVE_LLM=1`)                                                       |
| API contract document matches the schemas                                                                                                                        | Unit test                                                                                                                                     |

## What is NOT verified

- **The extension has never been run on a real call.** Chrome allows tab capture only after a real click on the toolbar icon, which automation cannot make; the test switch skips that rule. Meet, Zoom web and Teams web are therefore untested. Follow [`MANUAL_TEST.md`](MANUAL_TEST.md).
- That the others stay audible while the tab is captured (the code routes the tab's sound back to the speakers; unheard by anyone yet).
- Whether Chrome's click rule still holds by the time Start is pressed, after the consent step. Asking for the tab from the service worker itself works.
- Edge. It is Chromium and should behave the same; nobody has loaded it there.
- Not published to the Chrome Web Store.

## Known limits

- **Browser calls only.** It cannot hear the Zoom or Teams desktop apps. The candidate must join in the browser (Zoom: "Join from your browser").
- **No phones.** Phone browsers do not run extensions and phone systems do not let one app record another's call.
- **Chrome and Edge only.** Firefox and Safari do not have the tab-capture feature.
- **Echo.** Without headphones the microphone also picks up the other side, so their words can land on the candidate's track. The popup recommends headphones.
- One interview at a time. Four hours at most; it stops by itself at the limit.
- Audio that cannot be uploaded (no connection, token removed) is kept on the computer for at most 24 hours, then deleted.
- If the call tab moves to a different site, the recording pauses, because the sign can no longer be shown there.
- The sign sits at the top centre of the call tab and cannot be moved; it may cover part of a call's own toolbar.
- Fonts: Bricolage Grotesque and Inter are used when installed on the computer; otherwise the system font. No font is downloaded.
- Each script bundle is about 470 kB because the validation library is included whole.

## The side panel for jobs

`panel/`, built with `npm run build:panel` into `dist-panel/` (with `ROLISH_ORIGIN`, as above) and loaded in Chrome the same way. Its server half is `app/src/modules/panel`. What it does and why: `docs/plans/side-panel.md`. The store listing: `docs/store/side-panel.md`.

`npm run build:panel:live` makes the one to try by hand: for app.rolish.in, with applying on the sites that are ready (`READY` in `build-panel.mjs`, now Naukri alone), into `dist-panel-live/`. How to try it: the top of `MANUAL_TEST.md`.

- `service-worker.ts` opens the panel on a click on the icon and runs `page.js` once in that tab. `page.ts` and `read/` read the page: `rules.ts` is what words and addresses alone can say (unit tests), `read.ts` looks at the page (`e2e/read.spec.ts`, in Chromium, on small pages in `e2e/pages.ts`).
- `panel.ts` holds what is known and asks Rolish; `screen-*.ts` draw it; `parts.ts` and `draw.ts` are the pieces.
- `ROLISH_PANEL_LINKEDIN=no` before the build makes a panel that reads nothing on LinkedIn (`panel/switches.ts`, `test/switch.test.ts`).
- Permissions: `sidePanel`, `activeTab`, `scripting`, `storage`, `alarms` (for applying, below), and one host: the Rolish origin. Job sites are optional hosts, asked for in the panel by "Allow job sites": without them Chrome forgets the press on the icon when a tab moves to another site. `test/panel.test.ts` fails if they grow, or if code outside `panel/apply/` appears that changes a page, sends from it or runs without a click. The `--e2e` build alone may also read the sites the tests answer for themselves, because a test cannot press Chrome's icon.
- `panel/contract.ts` and `panel/linkedin.ts` are copies of the app's files; a test in the app checks that.
- When a site moves things: add its page to `e2e/pages.ts` as it is now, and change `SITES` in `read.ts`.
- Read by hand on 30 December 2026 without signing in: IIMJobs, Hirist, Lever, Greenhouse and Ashby. **Not verified:** a real click on the toolbar, the panel beside a page, LinkedIn, Naukri, Indeed, Instahyre, Foundit, Workday and SmartRecruiters as they are today, Edge.

### Applying to approved jobs

`panel/apply/`, in the same extension. A person approves a job in Rolish. This part opens it in a tab they can see, fills in the form, attaches the resume, sends it once and looks for the site's own confirmation. **The one switch is in Rolish** ("Job sites"), where the rules of each site are read first. The panel has none: it lists the sites that are on there and how each stands, asks Chrome for a site when Chrome has not allowed it ("Allow in Chrome"), and can pause everything. Before each application the runner asks Rolish again which sites are on, and does nothing on any other. "Company career pages" stands for Greenhouse, Lever and Ashby (`PLACES` in `sites.ts`).

**The first one is theirs.** On a site with a sign-in, the person makes the last press until Rolish says otherwise (`mayPress`) and one application has been confirmed in this browser (`apply:proven`). The form is left open, Rolish hears `needs_you` with `send`, and when the site confirms it hears `applied`. On Indeed it is always theirs. Each site has a number for the day, counted here (`perDay`). A portal's "Apply on company site" is followed; the form is filled in there if that page is one of ours and switched on. Such a one counts for the company page's system, never for the portal: Rolish hears it as `appliedOn`.

**Sites whose form we do not know** (Foundit, Shine, TimesJobs, Instahyre, Hirist, IIMJobs, Cutshort, Apna, Internshala, Wellfound, WorkIndia, Glassdoor) are one table, `HELPED` in `sites.ts`, and one way of working, `help.ts`. The job opens in a tab. The person presses "Apply" and every other button. Rolish fills in only what it is certain of by words, kind and unit (`certain.ts`), leaves what is filled in already, puts a dashed line around what is theirs, and asks "Did it go through?". Their yes is told as `sent_by_person`, not as the site's word. A site that gets a recipe moves out of the table.

| File                    | Job                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| `runner.ts`, `state.ts` | One application at a time. All of it is kept in Chrome's storage, because Chrome puts the worker to sleep |
| `worker.ts`             | The runner's hands in Chrome: tabs, the alarm, messages                                                   |
| `page.ts`, `sign.ts`    | In the tab: fills in, presses, watches. The sign at the top says so, with Stop                            |
| `recipes/*.ts`          | One file for each site, all of the shape in `recipe.ts`                                                   |
| `help.ts`, `certain.ts` | The sites without a recipe: what is certain is filled in, all presses are the person's                    |
| `details.ts`            | How a form is built, without anything typed, for "Copy form details"                                      |
| `match.ts`              | Which answer belongs to which question, or none                                                           |
| `signs.ts`              | A check for a person, a code, a sign-in page, a limit                                                     |
| `contract.ts`           | The app's `modules/apply/runner-contract.ts`, byte for byte                                               |

What it keeps to:

- **Never twice.** Rolish hears "submitting", and `pressed` is written down, before the page may press. If either fails, nothing is pressed. After the press it only waits; no confirmation is reported as "could not confirm" and is not tried again. One that was pressed before (`resumed`) is only looked at: an open question form is carried on with, and nothing leads back to the first button.
- **Never a guess.** An answer is used only for the very question it was given to, and only if it is one of the options. Pay, notice period, right to work, disability, gender, caste and age are never filled from the profile. The one exception is `certain.ts`: on a form that the person sends themselves, notice, pay and years go in when the field says exactly what it counts in ("Current CTC (in lakhs)"); "Current CTC" alone stays empty. A required question without an answer goes back to the person.
- **No tricks.** It solves no CAPTCHA, types no code or password, reads no cookie, imitates no hand and hides nothing. At any of these it stops and leaves the tab to the person.
- Rolish hears only how it went, the questions of the form, and the site's own words of confirmation.

**Seen and not seen.** [`RECIPES.md`](RECIPES.md) says for each site what we saw and what we assume. The forms of all fifteen portals were **not seen at all**. No real application has been sent on any site. A person must try each once: [`MANUAL_TEST.md`](MANUAL_TEST.md#try-applying-from-the-side-panel).

**Tests.** `test/apply-*.test.ts` for matching and state. `e2e/apply.spec.ts` runs the real build against our own copies of the forms (`e2e/forms.ts`) and a fake Rolish (`e2e/fake-rolish.ts`); its Chromium can find no host but this computer. `APPLY_SHOTS=<folder>` keeps a picture of each screen. When a site changes, change its copy first, see the test fail, then change the recipe.
