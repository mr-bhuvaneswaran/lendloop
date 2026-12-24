#!/bin/sh
# Loads the secrets as n8n credentials, imports the workflows and publishes
# them. Runs once per n8n data volume; delete the marker to run it again.
set -eu

: "${N8N_WEBHOOK_SECRET:?Set N8N_WEBHOOK_SECRET in n8n/.env}"
: "${CONVEX_HTTP_SECRET:?Set CONVEX_HTTP_SECRET in n8n/.env}"
: "${CONVEX_SITE_URL:?Set CONVEX_SITE_URL in n8n/.env}"

here=$(cd "$(dirname "$0")" && pwd)
data="${N8N_USER_FOLDER:-$HOME}/.n8n"
marker="$data/.lendloop-ready"
[ -f "$marker" ] && exit 0
mkdir -p "$data"

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
mkdir "$work/workflows"

# n8n encrypts the credentials on import; the plain copy is deleted on exit.
WORK="$work" WORKFLOWS="$here/workflows" node -e '
  const fs = require("fs");
  const { WORK, WORKFLOWS, CONVEX_SITE_URL } = process.env;
  const credential = (id, name, hmacSecret) => ({ id, name, type: "crypto", data: { hmacSecret } });
  fs.writeFileSync(WORK + "/credentials.json", JSON.stringify([
    credential("lendloopWebhook1", "LendLoop webhook secret", process.env.N8N_WEBHOOK_SECRET),
    credential("lendloopConvex01", "LendLoop Convex secret", process.env.CONVEX_HTTP_SECRET),
  ]));
  const site = CONVEX_SITE_URL.replace(/\/+$/, "");
  for (const file of fs.readdirSync(WORKFLOWS)) {
    const text = fs.readFileSync(WORKFLOWS + "/" + file, "utf8");
    fs.writeFileSync(WORK + "/workflows/" + file,
      text.replaceAll("https://YOUR-DEPLOYMENT.convex.site", site));
  }
'

n8n import:credentials --input="$work/credentials.json"
n8n import:workflow --separate --input="$work/workflows"
# The two called by others go first.
for id in lendloopSigned01 lendloopErrors01 lendloopNotify01 lendloopOverdue1; do
  n8n publish:workflow --id="$id"
done
touch "$marker"
