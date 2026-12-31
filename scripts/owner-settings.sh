#!/usr/bin/env bash
# Stops a deploy when a setting that says who runs the site is missing: without
# it the pages and the mail name an invented person (apps/api/src/lib/owner.ts,
# apps/web/lib/owner.ts). Says which are missing, never what any of them hold.
#
#   Usage:  bash scripts/owner-settings.sh     (scripts/deploy.sh runs it)
set -uo pipefail
ROOT="${OWNER_SETTINGS_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
missing=0

need() {
  local file="$1" key
  shift
  for key in "$@"; do
    if ! grep -qsE "^${key}=[\"']?[^\"'[:space:]]" "$ROOT/$file"; then
      echo "!!! $file has no $key"
      missing=1
    fi
  done
}

need apps/api/.env \
  OWNER_NAME OWNER_EMAIL FLOORS_EMAIL \
  OFFICE_FIRM OFFICE_EMAIL OFFICE_PHONE \
  SBT_MAILING_ADDRESS OFFICE_FOUNDER_USERNAME
# Read when the site is built, so they have to be there before it.
need apps/web/.env.local \
  NEXT_PUBLIC_OWNER_NAME NEXT_PUBLIC_OFFICE_FIRM \
  NEXT_PUBLIC_OFFICE_EMAIL NEXT_PUBLIC_MAILING_ADDRESS

if [ "$missing" -ne 0 ]; then
  echo "!!! Nothing was changed. The two .example files beside them say what each is for."
  exit 1
fi
echo "   OK: the owner's settings are all there"
