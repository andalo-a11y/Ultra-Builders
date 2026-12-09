#!/usr/bin/env bash
# Builds a private, throwaway copy of the whole site on this machine for a rehearsal:
# local Supabase in Docker (database, logins, file storage) with our migrations, fake accounts
# (owner, office, two field workers, two subs from different companies, someone from another company), a copy of the
# Project Hub data, switched to "website editing" mode, and the real site built against it.
# Nothing here touches the live site or real people.
#
#   bash scripts/rehearsal/setup.sh <hub export dir> <hub files dir> [work dir]
#   then: node scripts/rehearsal/roles.cjs && node scripts/rehearsal/clicks.cjs   (see README.md)
set -euo pipefail
EXPORT=${1:?hub export dir (ArtifactData out_dir)}; FILES=${2:?hub files dir}
WORK=${3:-${REHEARSAL_DIR:-$(mktemp -d)}}; REPO=$(cd "$(dirname "$0")/../.." && pwd)
CLI="npx -y supabase@2.65.3"
export NO_PROXY=127.0.0.1,localhost
docker info >/dev/null 2>&1 || { (dockerd >"$WORK/dockerd.log" 2>&1 &); for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done; }
# REHEARSAL_STACK=<name> REHEARSAL_PORT=<n>: a second rehearsal beside one already running (another agent's, the
# nightly's): its own Docker stack "supabase_*_<name>" on ports n+21 (API), n+22 (database), n+24 (test inbox), and the
# site on REHEARSAL_SITE_PORT. Only that stack is cleared; other stacks are left alone. Default: the usual 54321…/3000.
STACK=${REHEARSAL_STACK:-}; PB=${REHEARSAL_PORT:-54300}; SITE_PORT=${REHEARSAL_SITE_PORT:-3000}
if [ -n "$STACK" ]; then
  docker ps -aq --filter "name=supabase_.*_${STACK}\$" | xargs -r docker rm -f >/dev/null 2>&1 || true
else
  # a rehearsal from an earlier run (other work dir) may still hold the ports: this machine is throwaway, clear them
  docker ps -aq --filter name=supabase_ | xargs -r docker rm -f >/dev/null 2>&1 || true
fi
mkdir -p "$WORK/shots" && cd "$WORK"
[ -f supabase/config.toml ] || $CLI init --force >/dev/null
rm -rf supabase/migrations supabase/templates && mkdir -p supabase/migrations supabase/templates && cp "$REPO"/supabase/migrations/*.sql supabase/migrations/
cp "$REPO"/supabase/templates/*.html supabase/templates/
SITE_PORT=$SITE_PORT PB=$PB STACK=$STACK python3 - <<'PY'
import re, os
p='supabase/config.toml'; s=open(p).read()
site=os.environ.get('SITE_PORT','3000'); pb=int(os.environ.get('PB','54300')); stack=os.environ.get('STACK','')
s=re.sub(r'^site_url = .*$', 'site_url = "http://localhost:%s"' % site, s, flags=re.M)
s=re.sub(r'(additional_redirect_urls = \[)[^\]]*\]', r'\1"http://localhost:%s"]' % site, s, count=1)
if stack: s=re.sub(r'^project_id = .*$', 'project_id = "%s"' % stack, s, flags=re.M)
for sec, off in [('api', 21), ('db', 22), ('studio', 23), ('inbucket', 24), ('analytics', 27)]:
    s=re.sub(r'(\['+sec+r'\]\n(?:.*\n)*?)port = \d+', lambda m: m.group(1) + 'port = %d' % (pb + off), s, count=1)
s=re.sub(r'^shadow_port = \d+', 'shadow_port = %d' % (pb + 20), s, flags=re.M)
s=re.sub(r'(\[db\.pooler\]\n(?:.*\n)*?)port = \d+', lambda m: m.group(1) + 'port = %d' % (pb + 29), s, count=1)
for sec in ['realtime','studio','analytics','edge_runtime']:   # not needed; realtime fails without IPv6
    s=re.sub(r'(\['+sec+r'\]\n(?:#.*\n)*)enabled = true', r'\1enabled = false', s, count=1)
# the test inbox (port 54324) catches sign-in code emails; nothing leaves this machine
s=re.sub(r'(\[inbucket\]\n(?:#.*\n)*)enabled = false', r'\1enabled = true', s, count=1)
s=re.sub(r'^email_sent = \d+', 'email_sent = 500', s, flags=re.M)        # many fake users sign in by code
s=re.sub(r'^(\s*)otp_expiry = \d+', r'\1otp_expiry = 600', s, flags=re.M)  # same as production: 10 minutes
if '[auth.email.template.magic_link]' not in s:
    s += '\n[auth.email.template.magic_link]\nsubject = "Your sign-in code"\ncontent_path = "./supabase/templates/sign-in-code.html"\n'
    s += '\n[auth.email.template.confirmation]\nsubject = "Your sign-in code"\ncontent_path = "./supabase/templates/sign-in-code.html"\n'
import os
# REHEARSAL_CAPTCHA=1: sign-in needs a Cloudflare Turnstile pass, as in production once it's on
# (docs/runbooks/bot-protection.md). Cloudflare's public TEST keys: every check passes, nothing real involved.
if os.environ.get('REHEARSAL_CAPTCHA') == '1' and '\n[auth.captcha]' not in s:
    s += '\n[auth.captcha]\nenabled = true\nprovider = "turnstile"\nsecret = "1x0000000000000000000000000000000AA"\n'
open(p,'w').write(s)
PY
$CLI stop --no-backup >/dev/null 2>&1 || true
$CLI start -x imgproxy,vector,supavisor,postgres-meta >/dev/null
# captcha rehearsal on a machine whose outbound HTTPS goes through an inspecting proxy: the local sign-in server must
# trust that proxy to reach Cloudflare's check (throwaway container only; nothing else changes)
if [ "${REHEARSAL_CAPTCHA:-}" = 1 ] && [ -f /root/.ccr/ca-bundle.crt ]; then
  AUTHC=$(docker ps --format '{{.Names}}' | grep "^supabase_auth_${STACK:-}" | head -1)
  docker exec -i -u 0 "$AUTHC" sh -c 'cat >> /etc/ssl/certs/ca-certificates.crt' < /root/.ccr/ca-bundle.crt && docker restart "$AUTHC" >/dev/null
  for i in $(seq 1 30); do [ "$(docker inspect -f '{{.State.Health.Status}}' "$AUTHC")" = healthy ] && break; sleep 1; done
fi
API=http://127.0.0.1:$((PB+21)); DB=postgresql://postgres:postgres@127.0.0.1:$((PB+22))/postgres
eval "$($CLI status -o env 2>/dev/null | grep -E '^(ANON_KEY|SERVICE_ROLE_KEY|PUBLISHABLE_KEY|SECRET_KEY)=')"
PUB=${PUBLISHABLE_KEY:-$ANON_KEY}; SECRET=${SECRET_KEY:-$SERVICE_ROLE_KEY}   # local throwaway keys only
TOKEN=rehearsal-$(openssl rand -hex 24)
ids=()
for who in owner office field field2 sub outsider sub2; do
  name=$(case $who in owner) echo "Olivia Owner";; office) echo "Oscar Office";; field) echo "Fiona Field";; field2) echo "Frank Field";; sub) echo "Sam Sub";; outsider) echo "Xavier Outside";; sub2) echo "Vera Volt";; esac)
  id=$(curl -sf --noproxy '*' -X POST "$API/auth/v1/admin/users" -H "apikey: $SECRET" -H "authorization: Bearer $SECRET" -H "content-type: application/json" \
    -d "{\"email\":\"$who@rehearsal.test\",\"password\":\"Rehearsal-Pass-2026\",\"email_confirm\":true,\"user_metadata\":{\"full_name\":\"$name\"}}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
  ids+=("$id")
done
C1=11111111-1111-1111-1111-111111111111; C2=22222222-2222-2222-2222-222222222222; P=33333333-3333-3333-3333-333333333333
psql "$DB" -v ON_ERROR_STOP=1 -q <<SQL
-- the fake people have already picked English, so suites don't stop at "Choose your language" (language-first.cjs
-- resets it to empty to test that screen); rehearsal copy only: people that suites create later also start in English
alter table public.profiles alter column lang set default 'en';
insert into public.profiles(id, full_name, email, lang) select id, raw_user_meta_data->>'full_name', email, 'en' from auth.users on conflict (id) do update set full_name = excluded.full_name, lang = coalesce(public.profiles.lang, 'en');
insert into public.companies(id, name, created_by) values ('$C1','Ultra Builders (rehearsal)','${ids[0]}'), ('$C2','Other Builders Co','${ids[5]}');
insert into public.company_members(company_id,user_id,role) values ('$C1','${ids[0]}','owner'),('$C1','${ids[1]}','office'),('$C1','${ids[2]}','field'),('$C1','${ids[3]}','field'),('$C2','${ids[5]}','owner');
insert into public.projects(id, company_id, name, address, created_by) values ('$P','$C1','Rehearsal website project','1 Test Rd, Telluride, CO 81435','${ids[0]}');
insert into public.project_assignments(project_id,user_id,company_id) values ('$P','${ids[2]}','$C1');
insert into public.project_guests(project_id,user_id,company_id,role,org_name,invited_by) values ('$P','${ids[4]}','$C1','sub','Sam''s Electric','${ids[0]}'),
  ('$P','${ids[6]}','$C1','sub','Volt Plumbing','${ids[0]}');   -- a second sub company (share builder v2: subs see only their own items)
insert into private.hub_sync_keys(company_id, key_hash) values ('$C1', encode(extensions.digest('$TOKEN','sha256'),'hex'));
SQL
SUPABASE_URL=$API SUPABASE_PUBLISHABLE_KEY=$PUB HUB_SYNC_TOKEN=$TOKEN node "$REPO/scripts/hub-sync.mjs" "$EXPORT" "$FILES" | tail -1
curl -sf --noproxy '*' -X POST "$API/rest/v1/rpc/hub_sync_go_live" -H "apikey: $PUB" -H "content-type: application/json" -H "x-hub-sync-token: $TOKEN" -d '{}' >/dev/null
# build the real site against it
rm -rf app && mkdir app && (cd "$REPO" && git ls-files -co --exclude-standard | grep -v '^netlify.toml$' | while read -r f; do mkdir -p "$WORK/app/$(dirname "$f")"; cp "$f" "$WORK/app/$f"; done)
ln -s "$REPO/node_modules" app/node_modules
cat > env.sh <<ENV
export NO_PROXY=127.0.0.1,localhost REHEARSAL_DIR=$WORK REHEARSAL_SYNC_TOKEN=$TOKEN REHEARSAL_SECRET=$SECRET
export NEXT_PUBLIC_SUPABASE_URL=$API NEXT_PUBLIC_SUPABASE_ANON_KEY=$PUB NEXT_PUBLIC_SITE_URL=http://localhost:$SITE_PORT
export REHEARSAL_SITE=http://localhost:$SITE_PORT REHEARSAL_BASE=http://localhost:$SITE_PORT REHEARSAL_DB=$DB REHEARSAL_INBOX=http://127.0.0.1:$((PB+24)) NEXT_PUBLIC_ASSISTANT_ROLES=owner,admin
# the assistant function runs on this machine (assistant-host.mjs, port base+99) and answers with the scripted fake
# model (fake-claude.mjs, port base+98); per stack, so two rehearsals side by side never share or stop each other's
export NEXT_PUBLIC_ASSISTANT_URL=http://127.0.0.1:$((PB+99)) REHEARSAL_AI_PORT=$((PB+99)) REHEARSAL_FAKE_MODEL_PORT=$((PB+98)) AI_DEPS=$WORK/ai-deps/node_modules
# the translate function the same way (assistant-host.mjs … translate, port base+97); the site calls it server-side
export TRANSLATE_FUNCTION_URL=http://127.0.0.1:$((PB+97)) REHEARSAL_TR_PORT=$((PB+97))
# the 3D walkthrough builder function the same way (assistant-host.mjs … walkthrough, port base+96)
export WALKTHROUGH_FUNCTION_URL=http://127.0.0.1:$((PB+96)) REHEARSAL_WT_PORT=$((PB+96))
ENV
[ "${REHEARSAL_CAPTCHA:-}" = 1 ] && echo "export NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA REHEARSAL_CAPTCHA=1  # Cloudflare test key" >> env.sh
. ./env.sh && (cd app && npx next build >/dev/null)
echo "READY. Start the site:  cd $WORK/app && . ../env.sh && npx next start -p $SITE_PORT -H 127.0.0.1"
echo "Then run:               . $WORK/env.sh && node $REPO/scripts/rehearsal/roles.cjs && node $REPO/scripts/rehearsal/clicks.cjs"
