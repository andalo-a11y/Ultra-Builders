#!/usr/bin/env bash
# Safe deploy: clean copy + real dependency install → build → PRIVATE preview → smoke test →
# only then make that exact preview live. Stops before going live if any page crashes.
# (2026-12-03: a deploy built with linked instead of installed dependencies crashed every page.)
#   bash scripts/deploy.sh            # needs the Netlify credential (proxy) and the NEXT_PUBLIC_* values below
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd); SITE_ID=4a9441d0-6f87-4e96-833e-58131dacfd31; SITE=ultra-builders-app
D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
export NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=${NODE_EXTRA_CA_CERTS:-/root/.ccr/ca-bundle.crt} NETLIFY_AUTH_TOKEN=${NETLIFY_AUTH_TOKEN:-proxy-injected}
export NEXT_PUBLIC_SUPABASE_URL=https://owxqtppmlwajfxphromd.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_uUWfXtRNxeDFUn6MT5L96w_OZiNQZQC
# Speed (2026-12-16): the public sign-in token key, so new server copies don't fetch it first (src/lib/supabase/jwks.ts).
# Public data. If the fetch fails the site still works (it fetches the key itself).
export NEXT_PUBLIC_SUPABASE_JWKS=$(curl -sf --max-time 10 "$NEXT_PUBLIC_SUPABASE_URL/auth/v1/.well-known/jwks.json" | python3 -c 'import json,sys;d=json.load(sys.stdin);assert d.get("keys");print(json.dumps(d,separators=(",",":")))' 2>/dev/null || true)
# Codex audit F10: the baked-in key is trusted for 24 h after this stamp only (revoked keys stop working by then).
export NEXT_PUBLIC_SUPABASE_JWKS_AT=$(( $(date +%s) * 1000 ))
export NEXT_PUBLIC_SITE_URL=https://ultra-builders-app.netlify.app NEXT_PUBLIC_AUTH_PROVIDERS=google NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN=ultrabuildersllc.com
# Owner 2026-12-08: the Google sign-in app was made External, so any Google account (Gmail too) can sign in.
export NEXT_PUBLIC_GOOGLE_FOR_EVERYONE=${NEXT_PUBLIC_GOOGLE_FOR_EVERYONE-1}
# assistant: on for owner/admin (owner OK 2026-12-07). Kept as the default so a plain deploy can't silently switch it
# off again (that happened 2026-12-07 with two invoice-fix deploys). Turn off for one deploy: NEXT_PUBLIC_ASSISTANT_ROLES= bash ...
export NEXT_PUBLIC_ASSISTANT_ROLES=${NEXT_PUBLIC_ASSISTANT_ROLES-owner,admin}
# bot check on sign-in (docs/runbooks/bot-protection.md): the PUBLIC Turnstile site key (owner 2026-12-06); set it empty to turn the widget off
export NEXT_PUBLIC_TURNSTILE_SITE_KEY=${NEXT_PUBLIC_TURNSTILE_SITE_KEY-0x4AAAAAAGjQ70OGdo55F_Qm}
(cd "$REPO" && git ls-files -co --exclude-standard | grep -v '^netlify.toml$' | while read -r f; do mkdir -p "$D/$(dirname "$f")"; cp "$f" "$D/$f"; done)
printf '[build]\n  command = "npm run build"\n  publish = ".next"\n' > "$D/netlify.toml"
cd "$D" && npm ci --no-audit --no-fund >/dev/null
npx -y netlify-cli@27.23.0 build --offline >/dev/null
test -f .netlify/functions-internal/___netlify-server-handler/node_modules/next/dist/server/lib/start-server.js || { echo "STOP: server bundle is missing Next.js"; exit 1; }
ls .netlify/functions 2>/dev/null | grep -q keep-warm && echo "  keep-warm: bundled" || echo "  note: keep-warm function not bundled"
# Speed (2026-12-09): Next's code files have the content's hash in their name, so they never change; without this rule
# Netlify serves them "max-age=0, must-revalidate" and every page load re-asks for each of them. Public code only.
printf '\n/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable\n' >> .netlify/static/_headers
# Speed step 1 (owner OK 2026-12-09): wallpapers and fonts are named by their content (a year); the old wallpaper
# address the Hub page names and the tab icon keep their names (a week). Same rules as next.config.ts.
printf '\n/wallpapers/*\n  Cache-Control: public, max-age=31536000, immutable\n/fonts/*\n  Cache-Control: public, max-age=31536000, immutable\n/glass-wallpaper.jpg\n  Cache-Control: public, max-age=604800\n/favicon.ico\n  Cache-Control: public, max-age=604800\n' >> .netlify/static/_headers
npx -y netlify-cli@27.23.0 deploy --no-build --site "$SITE" --dir .netlify/static --json 2>/dev/null > draft.json
ID=$(python3 -c "import json;print(json.load(open('draft.json'))['deploy_id'])"); URL=$(python3 -c "import json;print(json.load(open('draft.json'))['deploy_url'])")
echo "preview: $URL"
for p in /login /invite/x /setup /auth/callback /home /hub /api/hub/read?parent=projects /manifest.webmanifest; do
  code=$(curl -s -o page.out -w "%{http_code}" "$URL$p")
  if [ "$code" -ge 500 ] || grep -q "has crashed" page.out; then echo "STOP: $p → $code on the preview; live site untouched"; exit 1; fi
  echo "  ok $code $p"
done
chunk=$(curl -s "$URL/login" | grep -o '/_next/static/[^"]*\.js' | head -1 || true)
[ -z "$chunk" ] || curl -sI "$URL$chunk" | grep -qi 'cache-control:.*immutable' || echo "  note: code files are not served immutable (check .netlify/static/_headers)"
curl -sf -X POST -H "Authorization: Bearer $NETLIFY_AUTH_TOKEN" "https://api.netlify.com/api/v1/sites/$SITE_ID/deploys/$ID/restore" >/dev/null
echo "LIVE: deploy $ID"
