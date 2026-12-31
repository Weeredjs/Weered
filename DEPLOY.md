# Deploying Weered

## Every deploy

On the server:

```bash
cd /opt/weered && git fetch -q origin && git merge --ff-only origin/main && bash server-deploy.sh main
```

Or from a computer with the code, which pushes your branch and runs the same thing over SSH:

```bash
WEERED_SERVER=user@your-server ./deploy.sh main
```

---

## What happens automatically

`server-deploy.sh` pulls the branch, installs packages if the lockfile moved, and works out
what changed since the last deploy (`scripts/deploy-mode.sh`). A web fix never restarts the
API, so nobody's chat connection drops. Then `scripts/deploy.sh` runs, in order, and stops
at the first failure:

1. **Guardrails** (`scripts/check.sh`): the API's type check (must be 0 errors) and the
   file-size tripwire.
2. **Web build**, beside the live site, swapped in when it's done. It's also the web's type
   check. A failed build changes nothing.
3. **API bundle** (`pnpm build`, esbuild into `dist/`).
4. **Restart** of `weered-web`, `weered-api` or both, whichever changed.
5. **Smoke test** (`scripts/smoke.sh`): health, sign-in, the chat connection, key endpoints.

To choose for yourself what goes out: `bash server-deploy.sh main full|web|api|none`.

Only one build runs on the server at a time. A second one waits for the first.

---

## Schema changes

This project deploys schema with **`prisma db push`**, not migrations (there is no
migrations directory, and `prisma migrate deploy` is not used). When the Prisma schema
changes, on the server and before the code that needs it goes live:

```bash
cd /opt/weered/apps/api && pnpm prisma db push && pnpm prisma generate
```

Then run a normal deploy. (Never use `prisma generate --no-engine`: a local Postgres needs
the Rust engine.)

---

## One-time setup (fresh server only)

```bash
bash /opt/weered/server-setup.sh
```

Then create the `.env` files by hand. The script prints where they go.

---

## Files

| File                | Purpose                                                                    |
| ------------------- | -------------------------------------------------------------------------- |
| `server-deploy.sh`  | On the server: pulls the branch, then hands off to `scripts/deploy.sh`.    |
| `scripts/deploy.sh` | **The deploy engine.** Guardrails, builds, restarts, smoke test.           |
| `scripts/check.sh`  | Guardrails (type gate and file-size tripwire), run by `scripts/deploy.sh`. |
| `scripts/smoke.sh`  | The smoke test, run by `scripts/deploy.sh`.                                |
| `deploy.sh`         | From your own computer: pushes the branch and runs `server-deploy.sh`.     |
| `server-setup.sh`   | Run once on a fresh server.                                                |

---

## If a deploy fails

On the server:

```bash
pm2 logs weered-api --lines 50

# Undo the last commit and deploy again
cd /opt/weered && git revert --no-edit HEAD && git push origin main && bash server-deploy.sh main
```

---

## PM2 cheat sheet (on the server)

```bash
pm2 list                  # all processes
pm2 logs weered-api       # the API's log
pm2 logs weered-web       # the web app's log
pm2 restart weered-api    # runs the last built bundle again; it doesn't rebuild
```

Don't run `pm2 update` or `pm2 kill`: both stop every process on the server.

---

## Postgres, Redis and LiveKit

These run in Docker and a deploy doesn't restart them. Redis is there for LiveKit; the API
doesn't use it (Weered is single-node by design, see SCALING.md).

```bash
cd /opt/weered && docker compose up -d    # only needed once
docker compose ps
```
