# The server

One Ubuntu 24.04 machine on AWS Lightsail in Mumbai runs the app, the worker and the website. The database is on Supabase and email goes through Resend. It was created on 27 December 2026 with the founder's yes: the instance `rolish-app`, the static address `rolish-address` (13.205.97.227), https://app.rolish.in and https://rolish.in.

## What is on it

| Part | What it does |
|---|---|
| Caddy | The only thing people reach (ports 80 and 443). It gets and renews the HTTPS certificates. It keeps no list of visitors. |
| `rolish-web` | The app. Only the machine itself can reach it. |
| `rolish-worker` | Background work: reminders, follow-ups, deletions. |
| `rolish-backup` | Copies the database each night at 02:00 in India and keeps seven days. |
| `rolish-watch` | Every two minutes: the app, its database, the worker, both public addresses, the certificate, last night's backup and the disk. Emails `ALERT_EMAILS` once when something is wrong, once a day while it lasts, and once when it is over. |
| `/etc/rolish/rolish.env` | The settings and secrets. Only root can read it. |
| `/srv/rolish` | The newest versions of the app. `current` is the one running. |
| `/var/lib/rolish/storage` | Uploaded files. They exist only here and in the disk snapshots. |

Security fixes for Ubuntu install themselves; a restart they need happens at 03:30 in India. Node, Caddy and the Postgres tools do not: once a month, `sudo apt update && sudo apt upgrade`.

## The private lock

`INVITED_EMAILS` holds the only addresses that may use Rolish. Everyone else sees the same sign-in screens, but no email is sent to them and no code lets them in. Taking an address off the list ends that person's session, connected assistants and browser recorder at once. Things to know:

- A hiring person's **work** address must be on the list too, or the code that proves it never arrives.
- Staff need to be on the list as well.
- Follow-ups already approved by somebody who was taken off still go out. They can be paused before.
- `everyone` opens Rolish. The app does not start without a choice.

## Everyday commands

Sign in from the founder's computer with `ssh -i ~/.ssh/rolish_server ubuntu@app.rolish.in`, or use "Connect using SSH" on the instance's page in Lightsail.

```sh
sudo rolish status                  # is everything well
sudo rolish set INVITED_EMAILS      # then type the whole new list
sudo rolish staff list
sudo rolish alert-test             # one email, to see that alerts arrive
sudo rolish logs worker
sudo rolish rollback                # the version before this one
```

New settings are tried first. If the app would not start with them, nothing changes.

## Setting it up

1. Lightsail, Mumbai: a 2 GB Ubuntu 24.04 instance, a static address, automatic snapshots at 21:00 UTC, half an hour after the backup, and ports 22, 80 and 443 open for IPv4 and IPv6.
2. GoDaddy: an A record `app` to the static address. The other records stay as they are.
3. Make a key pair for GitHub's deliveries. Copy `deploy/` to the server and run `sudo DEPLOY_PUBLIC_KEY="…" deploy/server/setup.sh`.
4. Fill in a copy of `deploy/server/rolish.env.example` outside the repository, and pipe it in over SSH: `sudo rolish settings`. Delete the copy.
5. On GitHub: the secret `DEPLOY_KEY` (the private key), and the variables `DEPLOY_KNOWN_HOST` (from `ssh-keyscan`, compared with the key shown on the server) and `DEPLOY_HOST`. The last one turns deliveries on.
6. Run the workflow on `main` again. When it is green, the app is live.
7. `sudo rolish status`, then `sudo rolish staff add EMAIL NAME`.

### Job pages at rolish.in/open-jobs

They are off until a person does this once, in this order:

1. Copy the new `deploy/` to the server and run `sudo deploy/server/setup.sh` again. It brings the new `rolish` command, which writes the web server's file, and the new service file, which tells the app where the built website is (`SITE_DIR`).
2. `sudo rolish set JOB_PAGES_ENABLED`, then type `1`. The web server now passes `/open-jobs` to the app. Nothing links there yet, and the pages have a plain header.
3. Run the workflow on `main` again, or push. Each delivery builds the website with the server's settings, so this one adds the links, the lines in `robots.txt` and the header and footer of the job pages.
4. Look at `https://rolish.in/open-jobs`, one kind of work, one company and `https://rolish.in/open-jobs/sitemap.xml`.
5. In Google Search Console, send in `https://rolish.in/open-jobs/sitemap.xml`. Put one page of each kind through "URL inspection", and one role posted on Rolish through the Rich Results Test.

To take them away: set it to `0` and deliver again. Every address then answers 404. What the pages show and why is in `docs/JOB_PAGES.md`.

## How an update goes live

Every push to `main` that passes all checks is delivered by itself. Changes to documents alone are not. The server unpacks the new version, updates the database, switches, restarts and looks. If the app does not answer or the worker stops, the version before comes back and the GitHub run fails.

**A migration must leave the version before it working**, because the database does not go back. Add first; remove in a later update.

### By hand, when GitHub cannot build

Only with the founder's yes, and only after every test has passed on this computer: GitHub's own checks, `deploy/test/server.sh` among them, are skipped. Done once, on 29 December 2026 (commit `5185b96`).

1. In a clean copy of `main` without `.env` files: `npm ci`, then `ENV_FILES=off npm run build` in `app/`.
2. On a Mac, ask for the server's kind of packages: `npm_config_os=linux npm_config_cpu=x64 npm_config_libc=glibc COPYFILE_DISABLE=1 deploy/package.sh release.tar.gz`. Look through the file for keys.
3. `sudo rolish backup` on the server.
4. As `deploy`, unpack into `/srv/rolish/releases/<UTC time>-<first 12 of the commit>`, with `umask 022` and `tar --no-same-owner`. Compare the checksum, and load `sharp`, `pg`, `next` and `tsx` there once.
5. As `deploy`: `/usr/local/lib/rolish/activate <that folder>`. It goes back by itself if the new version does not answer.

## Putting a backup back

Into a new, empty database, never over the one in use:

```sh
psql "$NEW_DATABASE_URL" -c 'DROP SCHEMA public CASCADE'
/usr/lib/postgresql/17/bin/pg_restore --exit-on-error --no-owner --dbname "$NEW_DATABASE_URL" rolish-….dump
```

On Supabase, then take the API roles' rights away again, as was done on 27 December 2026. Point `DATABASE_URL` at the new one with `sudo rolish set DATABASE_URL`. If the whole machine is lost, start a new one from the newest snapshot and move the static address to it.

Somebody who deleted their account is still in the copies for up to 15 days. After restoring one, delete again whoever left since.

## Tested

`deploy/test/server.sh` runs on GitHub with every change. It sets up a whole server, signs in over HTTPS, delivers a version that breaks and one with a bad migration, updates while somebody uses the app, rolls back, and restores a backup. It cannot test AWS itself, public certificates or Supabase.

## Known gaps

- Alerts come from the server itself. While the whole machine is off, or Resend is, nobody is told until it is back. Before real users: a monitor from outside on `/api/health`.
- One machine: if it is down, so is Rolish.
- How long an answer to "Send code" takes could show a patient stranger whether an address is on the invited list.
