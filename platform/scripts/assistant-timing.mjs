// Measures the assistant on 10 fixed, realistic questions (plan-assistant-v2 phase A step 5, owner OK 2026-12-14):
// time to first words, total time, rounds, tokens and cost per question. Writes a JSON file and a Markdown table.
//
// COSTS MONEY against the real assistant (each question is a real model run, counted in the company's monthly cap).
// Run it against production only with the owner's knowledge. It never runs by itself (no test suite calls it).
//
//   ASSISTANT_URL=https://<project>.supabase.co/functions/v1/assistant \
//   ASSISTANT_TOKEN=<a signed-in person's access token> ASSISTANT_COMPANY=<company uuid> \
//   [ASSISTANT_ANON_KEY=<the public anon key>] [ASSISTANT_PROJECT=<project id for the per-project questions>] \
//   [ASSISTANT_THINK=1] [ASSISTANT_ORIGIN=https://ultra-builders-app.netlify.app] \
//   node scripts/assistant-timing.mjs [out-dir] [--only 1,3,5] [--label before|after]
//
// Against the rehearsal stack's fake assistant (free; no AI key): nightly.sh starts the real function code with
// fake-claude.mjs (port $AP, 54399 by default; REHEARSAL_PORT stacks shift it). Instead of a token the script can sign
// in a rehearsal login itself (rehearsal only; never put a real password in a command line):
//   ASSISTANT_URL=http://127.0.0.1:54399 ASSISTANT_COMPANY=<rehearsal company uuid> \
//   SUPABASE_URL=<rehearsal API url> ASSISTANT_ANON_KEY=<rehearsal anon key> \
//   ASSISTANT_EMAIL=owner@rehearsal.test ASSISTANT_PASSWORD=Rehearsal-Pass-2026 node scripts/assistant-timing.mjs <dir>
// The fake answers every question with one short line, so the numbers there only prove the script works.
//
// The login token is read from the environment only and is never written to the output. Each question starts a new
// chat (no chat_id), so earlier answers don't change the next one; the chats are the person's own and are listed in
// their Assistant page like any other.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PROJECT = process.env.ASSISTANT_PROJECT || "";
const on = PROJECT ? ` on project ${PROJECT}` : " on our biggest active job";
// The 10 questions (fixed so before/after runs compare like with like).
export const QUESTIONS = [
  { id: 1, kind: "unpaid bills on a project", q: `Which bills are still unpaid${on}? Total owed?` },
  { id: 2, kind: "billed and not funded", q: "Which bills are billed and not funded right now, across all projects? Total by project." },
  { id: 3, kind: "what's due this week", q: "What's due this week? Deadlines, deliveries and phases starting or finishing." },
  { id: 4, kind: "inspections this week", q: "What inspections are scheduled this week, and which ones still need a result?" },
  { id: 5, kind: "budget vs spent", q: `Budget vs spent${on}: how much is left?` },
  { id: 6, kind: "an RFI status", q: `What's the status of the latest RFI${on}? Has it been answered?` },
  { id: 7, kind: "a schedule question", q: `When is framing supposed to finish${on}, and is anything after it at risk?` },
  { id: 8, kind: "a vendor's open bills", q: "What do we owe Builders FirstSource across all jobs, oldest first?" },
  { id: 9, kind: "a punch list count", q: `How many punch items are still open${on}, and how many are high priority?` },
  { id: 10, kind: "a general question", q: "What's the usual lead time for a residential framing inspection in Colorado, and what do inspectors check?" },
];

const PRICE_NOTE = "cost = what the function itself reports (done.stats.cost, priced by _shared/ai.ts costUsd)";

function args() {
  const a = process.argv.slice(2);
  const o = { out: "assistant-timing-out", only: null, label: "" };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--only") o.only = a[++i].split(",").map(Number);
    else if (a[i] === "--label") o.label = a[++i];
    else o.out = a[i];
  }
  return o;
}

async function one(url, token, company, anon, origin, think, item) {
  const t0 = performance.now();
  let first = null, steps = 0, text = "", stats = null, error = null, status = 0;
  try {
    const r = await fetch(url, { method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(anon ? { apikey: anon } : {}), ...(origin ? { Origin: origin } : {}) },
      body: JSON.stringify({ company_id: company, message: item.q, ...(think ? { think: true } : {}) }) });
    status = r.status;
    if (!r.ok || !r.body) { error = (await r.text()).slice(0, 200); }
    else {
      const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const line = buf.slice(0, i).replace(/^data: /, ""); buf = buf.slice(i + 2);
          let e; try { e = JSON.parse(line); } catch { continue; }
          if (e.type === "text" && String(e.delta).trim()) { if (first === null) first = performance.now() - t0; text += e.delta; }
          else if (e.type === "text") text += e.delta;
          else if (e.type === "step") steps++;
          else if (e.type === "done") stats = e.stats ?? null;
          else if (e.type === "error") error = String(e.message);
        }
      }
    }
  } catch (e) { error = String(e?.message ?? e); }
  const total = performance.now() - t0;
  return { id: item.id, kind: item.kind, question: item.q, status, firstWordsMs: first === null ? null : Math.round(first), totalMs: Math.round(total),
    rounds: stats?.rounds ?? null, steps, effort: stats?.effort ?? null,
    tokens: stats ? { in: stats.in, cacheRead: stats.cacheRead, cacheWrite: stats.cacheWrite, out: stats.out } : null,
    costUsd: stats?.cost ?? null, answerChars: text.length, error };
}

const sec = (ms) => (ms === null || ms === undefined ? "—" : (ms / 1000).toFixed(1) + " s");
const median = (xs) => { const v = xs.filter((x) => typeof x === "number").sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : null; };

export function table(rows) {
  const head = "| # | Question | First words | Total | Rounds | Steps | Effort | Tokens in (fresh / cache read / cache write) | Tokens out | Cost |\n|---|---|---|---|---|---|---|---|---|---|";
  const body = rows.map((r) => `| ${r.id} | ${r.kind}${r.error ? " (error)" : ""} | ${sec(r.firstWordsMs)} | ${sec(r.totalMs)} | ${r.rounds ?? "—"} | ${r.steps} | ${r.effort ?? "—"} | ${r.tokens ? `${r.tokens.in} / ${r.tokens.cacheRead} / ${r.tokens.cacheWrite}` : "—"} | ${r.tokens?.out ?? "—"} | ${r.costUsd === null ? "—" : "$" + r.costUsd.toFixed(4)} |`);
  const cost = rows.reduce((t, r) => t + (r.costUsd ?? 0), 0);
  const foot = `\n\nMedian first words ${sec(median(rows.map((r) => r.firstWordsMs)))} · median total ${sec(median(rows.map((r) => r.totalMs)))} · total cost $${cost.toFixed(4)} (${PRICE_NOTE}).`;
  return [head, ...body].join("\n") + foot;
}

async function main() {
  const o = args();
  const url = process.env.ASSISTANT_URL, company = process.env.ASSISTANT_COMPANY;
  const anon = process.env.ASSISTANT_ANON_KEY || "", origin = process.env.ASSISTANT_ORIGIN || "", think = process.env.ASSISTANT_THINK === "1";
  let token = process.env.ASSISTANT_TOKEN;
  if (!token && process.env.ASSISTANT_EMAIL && process.env.SUPABASE_URL) {   // rehearsal: sign in the test login
    const r = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: anon, "Content-Type": "application/json" },
      body: JSON.stringify({ email: process.env.ASSISTANT_EMAIL, password: process.env.ASSISTANT_PASSWORD ?? "" }) });
    token = (await r.json().catch(() => ({}))).access_token;
  }
  if (!url || !token || !company) { console.error("Set ASSISTANT_URL, ASSISTANT_COMPANY and ASSISTANT_TOKEN (or, rehearsal only, ASSISTANT_EMAIL/ASSISTANT_PASSWORD with SUPABASE_URL); see the top of this file."); process.exit(2); }
  const list = QUESTIONS.filter((q) => !o.only || o.only.includes(q.id));
  const rows = [];
  for (const item of list) {          // one at a time: parallel runs would measure each other
    const r = await one(url, token, company, anon, origin, think, item);
    rows.push(r);
    console.log(`${r.id}. ${r.kind}: first words ${sec(r.firstWordsMs)}, total ${sec(r.totalMs)}, rounds ${r.rounds ?? "—"}, cost ${r.costUsd ?? "—"}${r.error ? " ERROR " + r.error : ""}`);
  }
  mkdirSync(o.out, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = join(o.out, `assistant-timing-${o.label ? o.label + "-" : ""}${stamp}`);
  const host = (() => { try { return new URL(url).host; } catch { return "?"; } })();
  writeFileSync(base + ".json", JSON.stringify({ at: new Date().toISOString(), host, think, label: o.label, rows }, null, 2));
  writeFileSync(base + ".md", `# Assistant timing ${o.label ? "(" + o.label + ") " : ""}${new Date().toISOString().slice(0, 16)}Z\n\nEndpoint host: ${host} · Think harder: ${think ? "on" : "off"}\n\n${table(rows)}\n`);
  console.log(`\nWrote ${base}.json and ${base}.md`);
  process.exit(rows.some((r) => r.error) ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
