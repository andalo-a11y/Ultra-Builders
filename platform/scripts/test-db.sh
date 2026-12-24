#!/usr/bin/env bash
# Spins up a throwaway local Postgres, applies the migrations, and runs the company-wall tests.
# Usage: bash scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
TMP=$(mktemp -d)
PORT=${PGPORT_TEST:-55432}
RUNAS=""
if [ "$(id -u)" = "0" ]; then
  id pgtest >/dev/null 2>&1 || useradd -M pgtest
  chown -R pgtest "$TMP"; chmod 755 "$TMP"
  RUNAS="runuser -u pgtest --"
fi
cleanup() { $RUNAS "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$TMP"; }
trap cleanup EXIT
$RUNAS "$PGBIN/initdb" -D "$TMP/data" -U postgres -A trust >/dev/null
$RUNAS "$PGBIN/pg_ctl" -D "$TMP/data" -o "-p $PORT -k $TMP -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null
PSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -X)
# Phase 1 (its own database): the share-v2 suites (0018-0022) and documents_money (0023, its guest check uses a
# share-v2 page; portals.sql repeats that check through Portals) set up shares with staff functions that 0024 (Portals)
# retires, so they run against the migrations before 0024 and keep guarding the 0022 rules Portals reuses.
"${PSQL[@]}" -c "create database legacy"
LPSQL=(psql -h "$TMP" -p "$PORT" -U postgres -d legacy -v ON_ERROR_STOP=1 -q -X)
"${LPSQL[@]}" -f supabase/tests/shim.sql
for f in supabase/migrations/*.sql; do [[ "$(basename "$f")" < "0024" ]] && "${LPSQL[@]}" -f "$f"; done
for t in supabase/tests/hub_shares.sql supabase/tests/hub_shares_files.sql supabase/tests/site_uploads.sql supabase/tests/share_v2.sql supabase/tests/documents_money.sql; do
  [ -f "$t" ] && "${LPSQL[@]}" -f "$t"
done
# Phase 2: every migration, then every other suite.
"${PSQL[@]}" -f <(grep -v "^create role" supabase/tests/shim.sql)   # roles are shared with phase 1
for f in supabase/migrations/*.sql; do "${PSQL[@]}" -f "$f"; done
for t in supabase/tests/walls.sql supabase/tests/hardening.sql supabase/tests/hub.sql supabase/tests/hub_edit.sql supabase/tests/hub_hardening.sql supabase/tests/money.sql supabase/tests/hub_read_many.sql supabase/tests/hub_file_links.sql supabase/tests/domain.sql supabase/tests/time.sql supabase/tests/time2.sql supabase/tests/time_other.sql supabase/tests/time_offline.sql supabase/tests/hub_speed.sql supabase/tests/push.sql supabase/tests/clock_in.sql supabase/tests/assistant.sql supabase/tests/saved_views.sql supabase/tests/guest_notes.sql supabase/tests/view_shares.sql supabase/tests/branding.sql supabase/tests/hub_link.sql supabase/tests/rfis.sql supabase/tests/playbooks.sql supabase/tests/estimator.sql supabase/tests/walkthroughs.sql supabase/tests/costbook_staff.sql supabase/tests/costbook_policy.sql supabase/tests/costbook_daily.sql supabase/tests/attacks14.sql supabase/tests/security.sql supabase/tests/portals.sql supabase/tests/messaging.sql supabase/tests/thumbs.sql supabase/tests/translations.sql supabase/tests/co_field.sql supabase/tests/daily_logs.sql supabase/tests/selections.sql supabase/tests/plans_takeoff.sql supabase/tests/file_link_hardening.sql supabase/tests/draw_names.sql supabase/tests/inspections.sql supabase/tests/needs.sql supabase/tests/draw_package.sql supabase/tests/takeoff_import.sql supabase/tests/project_status.sql supabase/tests/budget_link.sql supabase/tests/leads.sql supabase/tests/event_notices.sql supabase/tests/event_notices_r6.sql supabase/tests/event_notices_r7.sql supabase/tests/project_journal.sql; do
  [ -f "$t" ] && "${PSQL[@]}" -f "$t"
done
