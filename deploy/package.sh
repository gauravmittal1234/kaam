#!/usr/bin/env bash
# Makes the one file a server runs: the built app with the packages it needs, and the website's
# sources. Run `npm ci` and `npm run build` in app/ first, on the kind of machine that will run it.
#   deploy/package.sh <output.tar.gz>
set -euo pipefail
out=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
root=$(cd "$(dirname "$0")/.." && pwd)
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

[ -f "$root/app/.next/BUILD_ID" ] || { echo 'Build the app first: npm run build in app/.' >&2; exit 1; }
mkdir -p "$stage/app" "$stage/site"
# Named one by one, so nothing else (.env files, uploads) can slip in.
(cd "$root/app" && tar -cf - --exclude='*.test.ts' --exclude='*.test.tsx' \
  --exclude='.next/cache' --exclude='.next/dev' --exclude='.next/types' \
  .next src scripts drizzle package.json package-lock.json next.config.ts tsconfig.json) |
  tar -xf - -C "$stage/app"
(cd "$root/site" && tar -cf - build.py marks.py plans.py site.css site.js img policies content logic) | tar -xf - -C "$stage/site"
(cd "$stage/app" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
tar -czf "$out" -C "$stage" app site
echo "Made $out ($(du -h "$out" | cut -f1 | tr -d ' '))"
