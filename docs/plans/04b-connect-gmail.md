# Phase 4b: Connect Gmail

Goal: a candidate connects their own Gmail, sends an approved pitch from it, gets replies on the threads Rolish started, and can disconnect. Built and tested against a fake Google only.

Checked against Google's pages on 27 Dec 2026: OAuth for web server apps, OAuth overview (refresh token expiry), native-app page (PKCE parameters), Gmail `users.getProfile`. Facts used: `access_type=offline` + `prompt=consent` for a refresh token; the `scope` field of the token answer says what was granted; refresh tokens last 7 days while the project is in testing; revoking one token removes the whole grant of that Google account to the project; revoke answers 200 or 400.

## Shape

| File | What |
|---|---|
| `lib/crypto/token-box.ts` | `sealToken` / `openToken`: AES-256-GCM, fresh nonce, key id in the text, purpose + user id as associated data |
| `lib/config.ts` | `google` (client, redirect address, endpoints), `tokenKeys`; `GOOGLE_TEST_BASE_URL` for tests, loopback only, refused in production |
| `adapters/google/oauth.ts` | `GoogleOAuth`: authorize address, code exchange, refresh, revoke, mailbox address. Errors carry a kind, never text from Google |
| `modules/mailbox/` | tables `mailboxes`, `mailbox_connect_attempts`; `startConnect`, `finishConnect`, `getMailbox`, `accessTokenFor`, `markRefused`, `disconnectMailbox` |
| `ports/mail.ts` | `mailboxId` on send and read; `lookUp` (is this send in the mailbox; if not, that key can never be posted) |
| `modules/outreach` | messages remember the mailbox they went from; `disconnectOwnMailbox`; `settleSend` |
| `app/api/gmail/callback/route.ts`, `app/actions/mailbox.ts` | routes |
| Preferences screen, pitch, tracker, messages | the card and the notices |
| `test/fake-google.ts`, `e2e-gmail/`, `playwright.gmail.config.ts` | the fake, and the whole flow in a browser |

`outreach` imports `mailbox`; `mailbox` imports neither `outreach` nor the port registry.

## Rules the code must keep

1. A connect attempt is bound to the user, the session and the browser (httpOnly cookie), used once, and lasts 10 minutes. The cookie value is also the PKCE verifier, so it is never stored on the server.
2. The return path is one of a short list of shapes, checked when stored.
3. One live mailbox per candidate and one candidate per address (revoking is per Google account, so sharing one would break the other).
4. Refresh happens under the mailbox row's lock: web and worker share one refresh. A dead token marks the mailbox only if it is still the stored one.
5. A thread is read, and a follow-up sent, only through the mailbox it was started from.
6. A reply is stored only while its mailbox is still connected (row lock), so nothing lands after a disconnect.
7. After "it is not there" the old key can never be posted again, by any job still running.

## Tests, by task

- token box: round trip, other user, other purpose, changed text, old key, unknown key.
- config: pairs, production needs, loopback only, values never printed.
- oauth client: parameters, answers, each failure kind, nothing secret in errors.
- connect: happy path; other user's callback; login CSRF; replay; missing cookie; expiry; cancelled; each missing scope; other address; address in use; return path.
- tokens: cache, one refresh for many callers, refused token, invalid_grant, reconnect during a refresh, disconnect during a refresh.
- disconnect: revoked, unreachable, already gone; reply text gone and stages kept; a late reply is not stored.
- outreach: mailbox bound to messages, old threads not read, settle both ways and its races.
- browser, both widths: connect, send, reply, disconnect; plus cancelled, unticked and expired.
