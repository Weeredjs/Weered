#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────
#  weered deploy — Mac / Linux
#
#  Usage:
#    WEERED_SERVER=user@your-server ./deploy.sh         # deploys current branch
#    WEERED_SERVER=user@your-server ./deploy.sh main    # deploys specific branch
#  WEERED_SSH_KEY is the key to use, when it isn't your default one.
# ─────────────────────────────────────────────────────────────

SERVER="${WEERED_SERVER:?set WEERED_SERVER to your server, as user@host}"
BRANCH="${1:-$(git branch --show-current)}"
LOGIN=(ssh -o StrictHostKeyChecking=accept-new)
if [ -n "${WEERED_SSH_KEY:-}" ]; then LOGIN+=(-i "$WEERED_SSH_KEY" -o IdentitiesOnly=yes); fi

echo -e "\033[36m\n== Deploying branch '$BRANCH' to $SERVER ==\033[0m"

git push origin "$BRANCH"
"${LOGIN[@]}" "$SERVER" "bash /opt/weered/server-deploy.sh '$BRANCH'"

if [ $? -eq 0 ]; then
  echo -e "\033[32m\n== Done. https://weered.ca is live. ==\033[0m"
else
  echo -e "\033[31m\n== Deploy failed. Look on the server: pm2 logs weered-api ==\033[0m"
  exit 1
fi
