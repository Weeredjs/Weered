#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  weered: push to main only when the local checks pass.
#
#  The guardrails (types, file sizes), the API's unit tests and the web's unit
#  tests, each run with its real exit code looked at, and the push only after
#  all three. Written because "run the tests | tail && git push" pushes
#  whatever the tests said: a pipe answers with its LAST command, and tail
#  always succeeds. A commit with a failing test reached main that way on
#  2026-11-13 (CI refused to deploy it).
#
#    bash scripts/push-checked.sh
#
#  CI is still the gate for a deploy. This only keeps a red commit off main.
# ─────────────────────────────────────────────────────────────
set -u
cd "$(dirname "$0")/.."

# A check of this computer's own, when it has one: words that belong in no
# public file can't be listed in one. It's given the commit and has the last
# word: git config weered.beforePush "<command>".
own_check() {
  local own
  own="$(git config --get weered.beforePush || true)"
  [ -z "$own" ] || $own "$(git rev-parse HEAD)" || {
    echo "NOT PUSHED: this computer's own check said no"
    exit 1
  }
}
own_check
LOGS="$(mktemp -d)"
trap 'rm -rf "$LOGS"' EXIT

# Each check keeps its own log and its real exit code. They run in pairs that
# don't touch each other: two at once is about as fast as four, and four made
# the slower web tests time out on a busy PC.
run() {
  local key="$1"
  shift
  "$@" >"$LOGS/$key" 2>&1
  echo $? >"$LOGS/$key.rc"
}

report() {
  local key="$1" name="$2" rc
  rc=$(cat "$LOGS/$key.rc" 2>/dev/null || echo 1)
  if [ "$rc" -ne 0 ]; then
    grep -E "FAIL|×|error TS|Test Files|Tests  |oversized" "$LOGS/$key" | head -30
    echo "NOT PUSHED: $name failed (exit $rc)"
    return 1
  fi
  local summary
  summary=$(grep -E "Tests  |GUARDRAILS PASSED" "$LOGS/$key" | tail -1 | sed 's/^ *//')
  echo "ok: $name${summary:+  ($summary)}"
}

run guard bash scripts/check.sh &
run api bash -c "cd apps/api && npx vitest run test/unit" &
wait
bad=0
report guard "guardrails" || bad=1
report api "API unit tests" || bad=1
[ $bad -eq 0 ] || exit 1

# The integration tests too, when the local test database answers (the
# weered_local_pg container, database weered_test). Unit tests alone let a
# changed response shape through: CI's integration job failed on every push
# from 42812d1b on 2026-12-06 for an afternoon, unseen.
TEST_DB="${WEERED_TEST_DB:-postgresql://weered:weered@127.0.0.1:15432/weered_test}"
db=0
if (exec 3<>/dev/tcp/127.0.0.1/15432) 2>/dev/null; then db=1; fi

run web bash -c "cd apps/web && npx vitest run" &
if [ $db -eq 1 ]; then
  run integration bash -c "cd apps/api && DATABASE_URL='$TEST_DB' npx prisma db push --skip-generate >/dev/null && DATABASE_URL='$TEST_DB' npx vitest run --config test/integration/vitest.config.ts" &
fi
wait
report web "web unit tests" || bad=1
if [ $db -eq 1 ]; then
  report integration "API integration tests" || bad=1
else
  echo "skipped: API integration tests (no local test database on :15432; CI still runs them)"
fi
[ $bad -eq 0 ] || exit 1

git fetch -q origin && git rebase -q origin/main || {
  echo "NOT PUSHED: could not rebase onto origin/main"
  exit 1
}
own_check
git push -q origin HEAD:main || {
  echo "NOT PUSHED: git push failed"
  exit 1
}
echo "pushed: $(git log --oneline -1)"
