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
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

step() {
  local name="$1"
  shift
  "$@" >"$LOG" 2>&1
  local rc=$?
  if [ $rc -ne 0 ]; then
    grep -E "FAIL|×|error TS|Test Files|Tests  |oversized" "$LOG" | head -30
    echo "NOT PUSHED: $name failed (exit $rc)"
    exit 1
  fi
  local summary
  summary=$(grep -E "Tests  |GUARDRAILS PASSED" "$LOG" | tail -1 | sed 's/^ *//')
  echo "ok: $name${summary:+  ($summary)}"
}

step "guardrails" bash scripts/check.sh
step "API unit tests" bash -c "cd apps/api && npx vitest run test/unit"
step "web unit tests" bash -c "cd apps/web && npx vitest run"

# The integration tests too, when the local test database answers (the
# weered_local_pg container, database weered_test). Unit tests alone let a
# changed response shape through: CI's integration job failed on every push
# from 42812d1b on 2026-12-06 for an afternoon, unseen.
TEST_DB="${WEERED_TEST_DB:-postgresql://weered:weered@127.0.0.1:15432/weered_test}"
if (exec 3<>/dev/tcp/127.0.0.1/15432) 2>/dev/null; then
  step "API integration tests" bash -c "cd apps/api && DATABASE_URL='$TEST_DB' npx prisma db push --skip-generate >/dev/null && DATABASE_URL='$TEST_DB' npx vitest run --config test/integration/vitest.config.ts"
else
  echo "skipped: API integration tests (no local test database on :15432; CI still runs them)"
fi

git fetch -q origin && git rebase -q origin/main || {
  echo "NOT PUSHED: could not rebase onto origin/main"
  exit 1
}
git push -q origin HEAD:main || {
  echo "NOT PUSHED: git push failed"
  exit 1
}
echo "pushed: $(git log --oneline -1)"
