#!/usr/bin/env bash
# Nightly test run (owner decision 2026-12-06): a private throwaway copy of the site on this machine with
# MADE-UP data only (scripts/rehearsal/fake-export — never real company data), then every automated test:
# database attack tests, 50 fake users (crowd), the two-way sync end to end (records and files), the email-attachment,
# note-rewrite and health-check scripts, and the browser tests per role (each fails on any broken picture or file link).
# Writes $WORK/nightly-report.json and prints one summary line per suite. Exit code 0 only if all passed.
#   bash scripts/rehearsal/nightly.sh [work dir] [crowd rounds]
set -uo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd); WORK=${1:-$(mktemp -d)}; ROUNDS=${2:-10}
# REHEARSAL_STACK / REHEARSAL_PORT / REHEARSAL_SITE_PORT (see setup.sh) run it beside another rehearsal on this machine;
# only this run's own site (whatever listens on its port) is stopped.
SP=${REHEARSAL_SITE_PORT:-3000}
stop_site() { pkill -f "next start -p $SP -H 127\.0\.0\.1$" 2>/dev/null; fuser -k "$SP/tcp" >/dev/null 2>&1; for i in $(seq 1 20); do curl -s --noproxy '*' -o /dev/null http://localhost:$SP/ || return 0; sleep 1; done; }
stop_site
cd "$REPO"; [ -d node_modules ] || npm ci --no-audit --no-fund >/dev/null
declare -A RES; LOG="$WORK/logs"; mkdir -p "$LOG"
# NIGHTLY_ONLY="a b c" runs only those suites (the setup steps between suites still run), e.g. to finish an interrupted run.
suite() { local name=$1; shift; if [ -n "${NIGHTLY_ONLY:-}" ] && [[ " $NIGHTLY_ONLY " != *" $name "* ]]; then return 0; fi; local t=$SECONDS; "$@" >"$LOG/$name.log" 2>&1; local rc=$?
  RES[$name]="$rc"; echo "$([ $rc = 0 ] && echo PASS || echo FAIL) $name ($((SECONDS-t))s) — $(grep -E 'PASSED|FAILED|checks passed|passed|failed' "$LOG/$name.log" | tail -1 | cut -c1-160)"; }
suite database bash scripts/test-db.sh
suite units bash -c 'node src/lib/file-sniff.test.mjs && node src/lib/safe-next.test.mjs && node --no-warnings --experimental-strip-types src/lib/supabase/jwks.test.mjs && node --no-warnings --experimental-strip-types src/lib/autoclose.test.mjs && node src/hub/shim-names.test.mjs && node --no-warnings --experimental-strip-types src/lib/views.test.mjs && node --no-warnings --experimental-strip-types src/lib/menu-def.test.mjs && node --no-warnings --experimental-strip-types src/lib/translate-detect.test.mjs && (cd supabase/functions/assistant && node --no-warnings --experimental-strip-types agent.test.mjs && node --no-warnings --experimental-strip-types update.test.mjs) && (cd supabase/functions/daily-log-weather && node --no-warnings --experimental-strip-types summary.test.mjs) && (cd supabase/functions/translate && node --no-warnings --experimental-strip-types translate.test.mjs) && (cd supabase/functions/walkthrough && node --no-warnings --experimental-strip-types walkthrough.test.mjs) && (cd supabase/functions/clock-out-reminders && node --no-warnings --experimental-strip-types reminders.test.mjs) && (cd supabase/functions/message-push && node --no-warnings --experimental-strip-types push.test.mjs)'
# the Claude scripts' own rules (owner 2026-12-08): sync decisions + file references, note-rewrite guards
suite script-units bash -c 'node scripts/hub-twoway.test.mjs && node scripts/hub-status.test.mjs && node scripts/hub-notes.test.mjs && node --no-warnings scripts/facts.test.mjs && node --no-warnings scripts/notefmt.test.mjs && node --no-warnings scripts/review-tidy.test.mjs && node scripts/ap-import.test.mjs && node --no-warnings scripts/drawdraft.test.mjs && node --no-warnings --experimental-strip-types scripts/offline.test.mjs && node --no-warnings --experimental-strip-types scripts/action-call.test.mjs && node --no-warnings scripts/photos-copy.test.mjs && node --no-warnings scripts/budgetlink.test.mjs && node --no-warnings scripts/linepick.test.mjs && node --no-warnings scripts/subs-import.test.mjs && node --no-warnings scripts/supplier-import.test.mjs && node --no-warnings scripts/supplier-import.audit.test.mjs && node --no-warnings scripts/supplier-import.r2.test.mjs && node --no-warnings scripts/supplier-import.r3.test.mjs && node --no-warnings scripts/supplier-import.r4.test.mjs && node --no-warnings scripts/supplier-import.r5.test.mjs && node --no-warnings scripts/supplier-import.r6.test.mjs && node --no-warnings scripts/supplier-import.r7.test.mjs && node --no-warnings scripts/supplier-import.gen.test.mjs && node --no-warnings scripts/closeout.test.mjs && node --no-warnings --experimental-strip-types supabase/functions/event-notices/notices.test.mjs && node --no-warnings scripts/costbook-import.test.mjs && node --no-warnings scripts/costbook-daily.test.mjs && node --no-warnings scripts/takeoff-worker.test.mjs && node --no-warnings --experimental-strip-types src/lib/estimator/book.test.mjs && node --no-warnings --experimental-strip-types src/lib/estimator/book-query.test.mjs && node --no-warnings --experimental-strip-types src/lib/estimator/xlsx-read.test.mjs && node --no-warnings --experimental-transform-types src/lib/estimator/takeoff-import.test.mjs && node --no-warnings scripts/leads-import.test.mjs'
suite playbooks bash -c 'node --no-warnings --experimental-strip-types --test supabase/functions/_shared/playbooks/*.test.ts supabase/functions/_shared/connectors/*/*.test.ts'
# made-up data + one event dated today (the calendar test looks for something this month)
rm -rf "$WORK/export" && mkdir -p "$WORK" && cp -r "$REPO/scripts/rehearsal/fake-export" "$WORK/export"
echo "{\"title\":\"Walkthrough (made up)\",\"date\":\"$(TZ=America/Denver date +%F)\"}" >"$WORK/export/projects/103-granite-ridge/events/today.json"
export REHEARSAL_MIN_PROJECTS=1
bash scripts/rehearsal/setup.sh "$WORK/export" "$REPO/scripts/rehearsal/fake-files" "$WORK" >"$LOG/setup.log" 2>&1 || { echo "FAIL setup — see $LOG/setup.log"; tail -20 "$LOG/setup.log"; exit 2; }
. "$WORK/env.sh"
(cd "$WORK/app" && npx next start -p $SP -H 127.0.0.1 >"$LOG/site.log" 2>&1 &)
for i in $(seq 1 60); do curl -sf --noproxy '*' -o /dev/null http://localhost:$SP/login && break; sleep 1; done
grep -q EADDRINUSE "$LOG/site.log" && { echo "FAIL site — port $SP already in use"; exit 2; }
# the assistant: real function code under Node + the scripted fake model (no AI key, no cost)
[ -d "$WORK/ai-deps/node_modules/@anthropic-ai/sdk" ] || npm i --prefix "$WORK/ai-deps" --no-audit --no-fund @anthropic-ai/sdk@1.17.0 unpdf@2.2.3 >"$LOG/ai-deps.log" 2>&1
# per stack (setup.sh: base+98 / base+99, defaults 54398 / 54399); stop only this run's own two processes, matched on
# their exact command line, so another rehearsal's assistant (or a shell whose text mentions these files) is never hit
FM=${REHEARSAL_FAKE_MODEL_PORT:-54398}; AP=${REHEARSAL_AI_PORT:-54399}; TP=${REHEARSAL_TR_PORT:-54397}; WP=${REHEARSAL_WT_PORT:-54396}
stop_ai() { pkill -f "^node scripts/rehearsal/fake-claude.mjs $FM\$" 2>/dev/null; pkill -f "assistant-host.mjs $AP\$" 2>/dev/null; pkill -f "assistant-host.mjs $TP translate\$" 2>/dev/null; pkill -f "assistant-host.mjs $WP walkthrough\$" 2>/dev/null; fuser -k "$FM/tcp" "$AP/tcp" "$TP/tcp" "$WP/tcp" >/dev/null 2>&1; true; }
stop_ai
(node scripts/rehearsal/fake-claude.mjs $FM >"$LOG/fake-claude.log" 2>&1 &)
(SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY ANTHROPIC_API_KEY=rehearsal-fake ANTHROPIC_BASE_URL=http://127.0.0.1:$FM \
  ASSISTANT_ORIGINS=http://localhost:$SP node --no-warnings --experimental-strip-types scripts/rehearsal/assistant-host.mjs $AP >"$LOG/assistant-host.log" 2>&1 &)
# the translate function (0033) the same way, on base+97, answering through the same fake model
(SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY ANTHROPIC_API_KEY=rehearsal-fake ANTHROPIC_BASE_URL=http://127.0.0.1:$FM \
  node --no-warnings --experimental-strip-types scripts/rehearsal/assistant-host.mjs $TP translate >"$LOG/translate-host.log" 2>&1 &)
for i in $(seq 1 30); do curl -s --noproxy '*' -o /dev/null -X OPTIONS http://127.0.0.1:$AP/ && break; sleep 1; done
# the 3D walkthrough builder function (0035) the same way, on base+96
(SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY ANTHROPIC_API_KEY=rehearsal-fake ANTHROPIC_BASE_URL=http://127.0.0.1:$FM \
  node --no-warnings --experimental-strip-types scripts/rehearsal/assistant-host.mjs $WP walkthrough >"$LOG/walkthrough-host.log" 2>&1 &)
for i in $(seq 1 30); do curl -s --noproxy "*" -o /dev/null -X OPTIONS http://127.0.0.1:$TP/ && break; sleep 1; done
for i in $(seq 1 30); do curl -s --noproxy "*" -o /dev/null -X GET http://127.0.0.1:$WP/ && break; sleep 1; done
# the 14-attacks repo/bundle scan (secrets in git history and in the built browser code of this copy, raw-HTML sinks)
suite security-scan node scripts/security-scan.mjs
suite crowd node scripts/rehearsal/crowd.mjs "$ROUNDS" "$WORK/crowd-report.json"
suite sync node scripts/rehearsal/sync-e2e.mjs
# owner 2026-12-08 (broken photos on the live site): files travel with synced records, email attachments onto records,
# note rewrites, the daily health check, every seeded file shown and opened per role. Before the browser suites, which
# add records of their own; every browser suite also fails on any broken picture or /_blob link (media-guard.cjs).
suite sync-files node scripts/rehearsal/sync-files-e2e.mjs
suite attach node scripts/rehearsal/attach-e2e.mjs
suite notes node scripts/rehearsal/notes-e2e.mjs
suite health node scripts/rehearsal/health-e2e.mjs
suite files-shown node scripts/rehearsal/files-shown.cjs
suite roles node scripts/rehearsal/roles.cjs
suite clicks node scripts/rehearsal/clicks.cjs
suite time node scripts/rehearsal/time.cjs
suite field-home node scripts/rehearsal/field-home.cjs
suite nav node scripts/rehearsal/nav.cjs
suite assistant node scripts/rehearsal/assistant.cjs
suite assistant-bar node scripts/rehearsal/assistant-bar.cjs
suite assistant-page node scripts/rehearsal/assistant-page.cjs
suite ui node scripts/rehearsal/ui.cjs
suite views node scripts/rehearsal/views.cjs
suite guests node scripts/rehearsal/guests.cjs
suite shares node scripts/rehearsal/shares.cjs
suite landing node scripts/rehearsal/landing.cjs
suite signin-lite node scripts/rehearsal/signin-lite.cjs
suite fixes node scripts/rehearsal/owner-fixes.cjs
suite layout node scripts/rehearsal/layout.cjs
suite reorder node scripts/rehearsal/reorder.cjs
suite board node scripts/rehearsal/board.cjs
suite web-board node scripts/rehearsal/web-board.cjs
suite account node scripts/rehearsal/account.cjs
suite look node scripts/rehearsal/look.cjs
suite projects-hub node scripts/rehearsal/projects-hub.cjs
suite rfis node scripts/rehearsal/rfis.cjs
suite spanish node scripts/rehearsal/spanish.cjs
suite spanish-office node scripts/rehearsal/spanish-office.cjs
suite portals node scripts/rehearsal/portals.cjs
suite language-first node scripts/rehearsal/language-first.cjs
suite words-file node scripts/rehearsal/words-file.cjs
suite picker node scripts/rehearsal/picker.cjs
# project status (0052, owner OK 2026-12-11): set / hidden / show closed / reopen / roles refused
suite project-status node scripts/rehearsal/project-status.cjs
suite attachments node scripts/rehearsal/attachments.cjs
suite uploads node scripts/rehearsal/uploads.cjs
# Dropbox → site photo copy job (owner OK 2026-12-14; scripts/photos-copy.mjs) with a stand-in Dropbox on this machine
suite photos-copy node scripts/rehearsal/photos-copy.cjs
suite invoices node scripts/rehearsal/invoices.cjs
suite change-orders node scripts/rehearsal/change-orders.cjs
suite daily-logs node scripts/rehearsal/daily-logs.cjs
# the project Journal (0059): days fill themselves in, one-tap approval, client page
suite journal node scripts/rehearsal/journal.cjs
# speed step 2 (owner OK 2026-12-11): lists from the device copy, saves with no signal (punch, photo, daily log), conflicts,
# money never offline, sign-out wipe, no money on the device for field without the switch, no store for guests
suite offline node scripts/rehearsal/offline.cjs
# Inspections tab (0046, owner OK 2026-12-10): full chain, files per step, punch items, All Projects filters, portals see nothing new
suite inspections node scripts/rehearsal/inspections.cjs
# client selections (0043): every role, phone and desktop, portal client / sub / architect (made-up data)
suite selections node scripts/rehearsal/selections.cjs
suite draws node scripts/rehearsal/draws.cjs
# owner 2026-12-09: Prepare next draw (a draft for Nicole; never sent)
suite draw-draft node scripts/rehearsal/draw-draft.cjs
suite draw-package node scripts/rehearsal/draw-package.cjs
suite supplier-materials node scripts/rehearsal/supplier-materials.cjs
suite estimates node scripts/rehearsal/estimates.cjs
suite schedule node scripts/rehearsal/schedule.cjs
suite closeout node scripts/rehearsal/closeout.cjs
suite binder node scripts/rehearsal/binder.cjs
suite budget node scripts/rehearsal/budget.cjs
suite budgetlink node scripts/rehearsal/budgetlink.cjs
suite documents node scripts/rehearsal/documents.cjs
suite calendar node scripts/rehearsal/calendar.cjs
suite invites node scripts/rehearsal/invites.cjs
suite overview node scripts/rehearsal/overview.cjs
suite readable-notes node scripts/rehearsal/readable-notes.cjs
suite hub-today node scripts/rehearsal/hub-today.cjs
suite clock-panel node scripts/rehearsal/clock-panel.cjs
suite boxes node scripts/rehearsal/boxes.cjs
# owner 2026-12-09: no "Pick a Project" anywhere (All Projects lists every section), one Estimate / Takeoff page, Cost Book in the phone menu
suite allprojects node scripts/rehearsal/allprojects.cjs
suite invoice-list node scripts/rehearsal/invoice-list.cjs
# pass B (owner 2026-12-09, "every single function has to be touched"): the owner's page flows again as office (same
# rights; the matrix's office column), the matrix's remaining sub / outsider / field cells, the routes no suite opened
for t in invoices change-orders draws draw-draft estimates schedule closeout budget documents calendar overview readable-notes; do
  suite office-$t env REHEARSAL_OWNER_AS=office node scripts/rehearsal/$t.cjs
done
suite matrix-gaps node scripts/rehearsal/matrix-gaps.cjs
# owner 2026-12-09: Needs Your Call cards and record notes laid out as question / summary / Facts / Assumptions / Opinion
suite review-cards node scripts/rehearsal/review-cards.cjs
# owner 2026-12-10: Needs Your Call buttons (Done / Update… / Ignore / Snooze / Resolved / Undo), suppliers out of Needs Attention
suite needs-buttons node scripts/rehearsal/needs-buttons.cjs
# Unpaid Bills in the app (owner 2026-12-09): import, tiles open it in-app, the sheet's rules, money-gating
suite unpaid-bills node scripts/rehearsal/unpaid-bills.cjs
# the estimator, then the Cost Book page like the Master Cost Book artifact on a production-size made-up book; all staff
# read it once 0036 runs, field without the money switch sees nothing before (owner 2026-12-09)
suite estimator node scripts/rehearsal/estimator.cjs
suite costbook node scripts/rehearsal/costbook.cjs
# Subcontractors page (owner 2026-12-09): import, staff only, EAS under Our crew, search/filters, version-checked edits
suite subs node scripts/rehearsal/subs.cjs
suite leads node scripts/rehearsal/leads.cjs
# Messages and plan markup (0029, owner 2026-12-09): chats, walls between subs, deleted/removed text, oversight, push text;
# plan sheets prepared in the browser, zoom/swipe/pinch, markup → RFI (Submitted) and Send to…, guests without plans
suite messages node scripts/rehearsal/messages.cjs
suite translation node scripts/rehearsal/translation.cjs
suite markup node scripts/rehearsal/markup.cjs
# long lists keep the person's place, presses always count, one press finishes a punch item (owner, 2026-12-23)
suite keep-place node scripts/rehearsal/keep-place.cjs
# Plans tab in the Hub + AI takeoff queue (0044, owner 2026-12-09): upload → sheets prepared → grid by set/revision,
# viewer and back, field/phone 2 across, sub portal sees shared sets only; Start takeoff, worker next/check/finish (no API)
suite plans node scripts/rehearsal/plans.cjs
suite takeoff-import node scripts/rehearsal/takeoff-import.cjs
# 3D walkthroughs (0035, owner 2026-12-09): every role, phone / iPad / computer, the disclaimer, a build from a made-up
# vector PDF with the fake model, the $10 stop, review / share / client portal, archive
suite walkthrough node scripts/rehearsal/walkthrough.cjs
# pass B: every role's main pages on an iPhone, an iPad and a computer (sideways scroll, 44 px taps, cut-off words, console
# errors, broken links, English on Spanish screens); then broken inputs on the forms; then the routes no suite opened
# (it signs the owner out at the end, so it runs after every suite that uses the owner's session)
suite devices node scripts/rehearsal/devices.cjs
suite abuse node scripts/rehearsal/abuse.cjs
suite routes node scripts/rehearsal/routes.cjs
# the owner's 14-attacks checklist in the browser (last: its wrong-sign-in-code step can use up the code-check limit)
suite attacks14 node scripts/rehearsal/attacks14.cjs
stop_ai
stop_site
python3 - "$WORK" <<PY
import json,sys
r={$(for k in "${!RES[@]}"; do printf '"%s":%s,' "$k" "${RES[$k]}"; done)}
json.dump({"suites":{k:("pass" if v==0 else "fail") for k,v in r.items()}},open(sys.argv[1]+"/nightly-report.json","w"),indent=1)
PY
for k in "${!RES[@]}"; do [ "${RES[$k]}" = 0 ] || exit 1; done; echo "ALL PASSED"
