#!/usr/bin/env bash
# CI helper: finds the kanji-classroom D1 database (creating it on the first run)
# and writes its id into wrangler.toml for this run only.
set -euo pipefail
find_id() { npx wrangler d1 list --json | node tools/d1-id.mjs; }
id=$(find_id)
if [ -z "$id" ]; then
  echo "No database yet: creating kanji-classroom"
  npx wrangler d1 create kanji-classroom > /dev/null
  id=$(find_id)
fi
[ -n "$id" ] || { echo "::error::Could not find or create the D1 database. Check that the API token has the D1 Edit permission."; exit 1; }
sed -i "s/REPLACE_WITH_YOUR_D1_ID/$id/" wrangler.toml
echo "Using database $id"
