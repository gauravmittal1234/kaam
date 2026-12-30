#!/usr/bin/env bash
# Sets up a whole Rolish server on this machine and tries to break it. For a throwaway Ubuntu
# 24.04 machine only (GitHub's): it changes the firewall, SSH and the web server.
#   DATABASE_URL=postgres://…@localhost/… deploy/test/server.sh release.tar.gz
# The redirects below are meant to run as the ordinary user.
# shellcheck disable=SC2024,SC2015
set -euo pipefail
[ "${CI:-}" = true ] || { echo 'Only for a throwaway machine.' >&2; exit 1; }
release=$(readlink -f "$1")
root=$(cd "$(dirname "$0")/../.." && pwd)
work=$(mktemp -d)
step() { printf '\n=== %s\n' "$*"; }
# Reads to the end. `grep -q` leaves at the first match, and what feeds it then fails.
has() { grep "$@" >/dev/null; }
die() { echo "FAILED: $*" >&2; exit 1; }
refused() { if "$@" >"$work/refused" 2>&1; then die "should have been refused: $*"; fi; }
explain() {
  local code=$?
  [ $code = 0 ] && return
  echo '--- who listens on the web ports'
  sudo ss -Htlnp '( sport = :80 or sport = :443 )' || true
  for unit in rolish-web rolish-worker rolish-prepare rolish-backup rolish-watch caddy; do
    echo "--- $unit"
    sudo journalctl -u "$unit" -n 40 --no-pager -o cat || true
  done
  exit $code
}
trap explain EXIT

APP=https://app.rolish.test
SITE=https://rolish.test
echo '127.0.0.1 app.rolish.test rolish.test www.rolish.test' | sudo tee -a /etc/hosts >/dev/null

step 'Set up, twice: the second time must change nothing that matters'
ssh-keygen -q -t ed25519 -N '' -f "$work/key"
for _ in 1 2; do sudo DEPLOY_PUBLIC_KEY="$(cat "$work/key.pub")" "$root/deploy/server/setup.sh"; done
sudo systemctl start ssh

step 'Settings: a bad file is refused, a good one is kept where only root can read it'
cat >"$work/env" <<T
APP_NAME=Rolish
APP_URL=$APP
SITE_URL=$SITE
TRUSTED_PROXY_HOPS=1
INVITED_EMAILS=asha.invited@example.test
DATABASE_URL=$DATABASE_URL
DATABASE_POOL_SIZE=6
AUTH_SECRET=server-test-auth-secret-not-a-real-one-0123456789
NOTIFY_ADAPTER=webhook
NOTIFY_WEBHOOK_URL=http://127.0.0.1:3191/notices
NOTIFY_WEBHOOK_SECRET=server-test-notice-secret-not-a-real-one
T
echo 'APP_NAME="Rolish"' >"$work/bad"
refused sudo rolish settings <"$work/bad"
sudo rolish settings <"$work/env"
[ "$(sudo stat -c '%U %a' /etc/rolish/rolish.env)" = 'root 600' ] || die 'the settings are readable'

step 'Deliver a version the way GitHub will'
deliver() { # file, a commit
  ssh -i "$work/key" -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/hosts" \
    -o IdentitiesOnly=yes -o BatchMode=yes deploy@127.0.0.1 "deploy $2" <"$1"
}
key_runs() { ssh -i "$work/key" -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$work/hosts" -o IdentitiesOnly=yes -o BatchMode=yes deploy@127.0.0.1 "$@" </dev/null; }
refused key_runs id
refused key_runs 'deploy ../../etc'
head -c 100000 "$release" >"$work/cut"
refused deliver "$work/cut" "$(printf 'c%.0s' {1..40})"
deliver "$release" "$(printf 'a%.0s' {1..40})"
first=$(readlink -f /srv/rolish/current)

step 'Over real HTTPS, through the web server'
for _ in $(seq 20); do curl -sk -o /dev/null -m 5 "$SITE/" && break; sleep 2; done
sudo cat /var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt >"$work/ca.crt"
get() { curl -sS --cacert "$work/ca.crt" -m 25 "$@"; }
[ "$(get "$APP/api/health")" = '{"ok":true}' ] || die 'the app does not answer'
get -o /dev/null -w '%{http_code} %{redirect_url}' "http://app.rolish.test/sign-in" | has "^308 $APP/sign-in" || die 'plain http is not sent to https'
get "$APP/sign-in" | has noindex || die 'search engines are not asked to stay away'
get "$SITE/" | has -i '<title>' || die 'the website does not answer'
get -o "$work/missing" -w '%{http_code}' "$SITE/no-such-page" | has '^404' || die 'a missing page is not a 404'
has -i '<title>' <"$work/missing" || die 'a missing page has no page of its own'
get -o /dev/null -w '%{redirect_url}' https://www.rolish.test/x | has "^$SITE/x" || die 'www does not lead to the website'
sudo ss -ltnH 'sport = :3100' | has '127.0.0.1:3100' || die 'the app is not on this machine only'
[ "$(sudo ss -ltnH 'sport = :3100' | wc -l)" = 1 ] || die 'the app is reachable around the web server'
(cd "$root/app" && SERVER_URL=$APP npx playwright test --config playwright.server.config.ts)

step 'A version that breaks goes back by itself; one with a bad migration never starts'
mkdir "$work/broken"
tar -xzf "$release" -C "$work/broken"
echo 'process.exit(1);' >"$work/broken/app/src/worker/main.ts"
tar -I 'gzip -1' -cf "$work/broken.tar.gz" -C "$work/broken" app site
refused deliver "$work/broken.tar.gz" "$(printf 'b%.0s' {1..40})"
grep -q 'Going back' "$work/refused" || die "it did not say it went back: $(cat "$work/refused")"
[ "$(readlink -f /srv/rolish/current)" = "$first" ] || die 'it did not go back'
echo 'SELECT no_such_thing;' >"$work/broken/app/drizzle/20991231_2359_broken.sql"
tar -I 'gzip -1' -cf "$work/broken.tar.gz" -C "$work/broken" app site
refused deliver "$work/broken.tar.gz" "$(printf 'd%.0s' {1..40})"
grep -q 'Nothing was switched' "$work/refused" || die "wrong reason: $(cat "$work/refused")"
[ "$(get "$APP/api/health")" = '{"ok":true}' ] || die 'the app did not survive'

step 'A good update, with people using the app, and back again'
(
  bad=0
  while [ ! -e "$work/stop" ]; do
    [ "$(get -o /dev/null -w '%{http_code}' "$APP/sign-in" || true)" = 200 ] || bad=$((bad + 1))
    sleep 0.2
  done
  echo "$bad" >"$work/failures"
) &
visitor=$!
deliver "$release" "$(printf 'e%.0s' {1..40})"
touch "$work/stop"
wait "$visitor"
[ "$(cat "$work/failures")" = 0 ] || die "$(cat "$work/failures") visits failed during the update"
[ "$(readlink -f /srv/rolish/current)" != "$first" ] || die 'it did not switch'
sudo rolish rollback
[ "$(readlink -f /srv/rolish/current)" = "$first" ] || die 'rollback did not go back'

step 'Settings the app would not start with are refused while it runs'
printf 'not-an-address' | refused sudo rolish set INVITED_EMAILS
printf 'postgres://nobody:wrong@localhost:5432/none' | refused sudo rolish set DATABASE_URL
[ "$(get "$APP/api/health")" = '{"ok":true}' ] || die 'the app did not survive'
printf 'asha.invited@example.test,ravi.invited@example.test' | sudo rolish set INVITED_EMAILS
sudo grep -c '^INVITED_EMAILS=' /etc/rolish/rolish.env | has -x 1 || die 'the setting is there twice'
get -o /dev/null -w '%{http_code}' "$SITE/open-jobs" | has '^404' || die 'the job pages are there while they are off'
printf 1 | sudo rolish set JOB_PAGES_ENABLED
for _ in $(seq 20); do get -o /dev/null -w '%{http_code}' "$SITE/open-jobs" | has '^200' && break; sleep 2; done
get -o "$work/jobs" -D "$work/jobs-heads" -w '%{http_code}' "$SITE/open-jobs" | has '^200' || die 'the job pages do not answer'
[ "$(grep -ci '^x-content-type-options:' "$work/jobs-heads")" = 1 ] || die 'a header of the job pages is sent twice'
get -o /dev/null -w '%{http_code}' "$SITE/open-jobs/sitemap.xml" | has '^200' || die 'the job pages have no sitemap'
get -o /dev/null -w '%{redirect_url}' "$APP/open-jobs" | has "^$SITE/open-jobs" || die 'the job pages stand on two addresses'
get "$SITE/" | has -i '<title>' || die 'the website is gone with the job pages on'
printf 0 | sudo rolish set JOB_PAGES_ENABLED
sudo rolish staff add ravi.invited@example.test 'Ravi Sample'
sudo rolish staff list | has 'Staff: 1' || die 'the staff command does not work'

step 'Back up, and put the copy back in an empty database'
sudo rolish backup
dump=$(sudo find /var/lib/rolish-backups -name '*.dump' | sort | tail -n 1)
sudo cat "$dump" >"$work/copy.dump"
[ "$(sudo stat -c '%a' "$dump")" = 600 ] || die 'the copy is readable'
psql "$DATABASE_URL" -qc 'CREATE DATABASE restored'
copy=${DATABASE_URL%/*}/restored
psql "$copy" -qc 'DROP SCHEMA public CASCADE'
/usr/lib/postgresql/17/bin/pg_restore --exit-on-error --no-owner --dbname "$copy" "$work/copy.dump"
for table in users staff_members schema_migrations; do
  is=$(psql "$copy" -Atc "SELECT count(*) FROM $table")
  [ "$is" -gt 0 ] && [ "$is" = "$(psql "$DATABASE_URL" -Atc "SELECT count(*) FROM $table")" ] || die "$table differs in the copy"
done

step 'Somebody is told when the worker stops, and when it is back'
python3 - "$work/alerts" <<'T' &
import http.server, sys
class Sink(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        with open(sys.argv[1], 'ab') as file:
            file.write(self.rfile.read(int(self.headers['Content-Length'])) + b'\n')
        self.send_response(200)
        self.end_headers()
    def log_message(self, *_):
        pass
http.server.HTTPServer(('127.0.0.1', 3192), Sink).serve_forever()
T
sink=$!
# The machine these tests borrow may have a nearly full disk of its own: that is not our finding.
sudo mkdir -p /run/systemd/system/rolish-watch.service.d
printf '[Service]\nEnvironment=ALERT_EMAILS=asha@example.test RESEND_API_KEY=not-a-real-one NOTIFY_FROM=rolish@example.test ALERT_ENDPOINT=http://127.0.0.1:3192/ ALERT_DISK_PERCENT=100\n' |
  sudo tee /run/systemd/system/rolish-watch.service.d/test.conf >/dev/null
sudo systemctl daemon-reload
sudo systemctl stop rolish-watch.timer
look() { sudo systemctl start rolish-watch.service || die 'the watcher failed'; }
touch "$work/alerts"
look
[ ! -s "$work/alerts" ] || die "it says something is wrong: $(cat "$work/alerts")"
sudo systemctl stop rolish-worker
look; look
[ ! -s "$work/alerts" ] || die 'it does not wait for a restart to pass'
look
has 'Background work has stopped' <"$work/alerts" || die 'nobody was told that the worker stopped'
sudo systemctl start rolish-worker
look
[ "$(wc -l <"$work/alerts")" = 2 ] || die 'nobody was told that it is over, or somebody was told twice'
kill $sink
sudo systemctl start rolish-watch.timer

step 'How it stands'
sudo rolish status | tee "$work/status"
[ "$(grep -c ': active' "$work/status")" = 5 ] || die 'something is not running'
for unit in rolish-web rolish-worker rolish-backup.timer rolish-watch.timer caddy; do systemctl is-enabled "$unit" >/dev/null || die "$unit would not start after a restart"; done
sudo ufw status | has 'Status: active' || die 'the firewall is off'
sudo sshd -T | has -x 'passwordauthentication no' || die 'SSH takes passwords'
for unit in rolish-web rolish-worker; do echo "$unit memory: $(($(systemctl show -p MemoryCurrent --value $unit) / 1048576)) MB"; done
sudo journalctl -u rolish-web -u rolish-worker -o cat --no-pager | grep -E '"level":"error"' | head -n 5 || true
echo 'The server works.'
