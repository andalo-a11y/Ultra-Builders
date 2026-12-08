// Rehearsal only: makes "a person changes the record while Claude's script is between reading and writing it" happen
// on cue. Loaded with `node --import ./race-hook.mjs <script>`; it wraps fetch, and just before the script's write RPC
// (hub_sync_write) for RACE_PATH it runs RACE_SQL against the rehearsal database (a person's edit through hub_write),
// RACE_TIMES times (default 1); "{n}" in RACE_SQL becomes 1, 2, … so each edit really changes something. Nothing else changes; the script under test is the real one.
import { execFileSync } from "node:child_process";

const PATH = process.env.RACE_PATH, SQL = process.env.RACE_SQL, DB = process.env.REHEARSAL_DB;
let left = Number(process.env.RACE_TIMES || 1), n = 0;
const real = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (PATH && SQL && left > 0 && /\/rpc\/hub_sync_write$/.test(String(url)) && init && typeof init.body === "string") {
    let b = {}; try { b = JSON.parse(init.body); } catch (e) {}
    if (b.p_path === PATH) { left--; execFileSync("psql", [DB, "-Atq", "-v", "ON_ERROR_STOP=1", "-c", SQL.split("{n}").join(String(++n))]); console.log(`race-hook: a person changed ${PATH} just before the write`); }
  }
  return real(url, init);
};
