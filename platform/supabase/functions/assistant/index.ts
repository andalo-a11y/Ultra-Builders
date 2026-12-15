// Supabase Edge Function: assistant (migration 0011, plan docs/adr/plan-assistant-phase1.md §2a).
//
// POST {mode:"client_update", company_id, project, from, to, lang} (Daily Logs, 0042) → plain JSON {title, body} or
//   {error: budget|no_logs|not_allowed|off}; the website's server calls it for "Draft it for me" (see update.ts).
// POST {company_id, chat_id?, message, context?: {project, tab}, think?: true} with the person's login token → a stream of
// server-sent events:
//   {type:"chat", id}  {type:"status", text}  {type:"step", id, tool, project?, collection?, include?, query?, count?}
//   {type:"step_done", id, ok}  {type:"text", delta}  {type:"proposal", id, summary}
//   {type:"done", stats:{rounds, effort, in, cacheRead, cacheWrite, out, cost}}  {type:"error", message}
// think: the chat's "Think harder" switch for this one question → effort "high"; otherwise "medium" (owner OK 2026-12-14).
// stats: counts only (no text), for the person's own chat and for scripts/assistant-timing.mjs.
// A proposal is shown as a card in the chat; the person approves / edits / rejects it there (assistant_decide, 0028).
// Deploy with "Verify JWT" ON (only signed-in people). Every database call is made with the person's own token, so
// the assistant sees what they may see. Secrets (function settings, never code): ANTHROPIC_API_KEY.
// Optional: ASSISTANT_ORIGINS (comma-separated websites allowed to call it; default the live site).
import { providerFor, costUsd } from "../_shared/ai.ts";
import { parseContext, runAgent, systemPrompt, type Db } from "./agent.ts";
import { extractText, getDocumentProxy } from "npm:unpdf@2.2.3";
import { draftClientUpdate, parseUpdateAsk } from "./update.ts";

declare const Deno: { env: { get(k: string): string | undefined }; serve(h: (r: Request) => Response | Promise<Response>): void };
const env = (k: string) => Deno.env.get(k) ?? "";
const ORIGINS = (env("ASSISTANT_ORIGINS") || "https://ultra-builders-app.netlify.app").split(",").map((s) => s.trim());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = ORIGINS.includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST", Vary: "Origin" }
    : {};
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  const json = (status: number, body: unknown) => Response.json(body, { status, headers: cors });

  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const body = await req.json().catch(() => null) as { mode?: unknown; company_id?: unknown; chat_id?: unknown; message?: unknown; context?: unknown; think?: unknown } | null;
  const updateAsk = body?.mode === "client_update" ? parseUpdateAsk(body as Record<string, unknown>) : null;
  if (body?.mode === "client_update" && !updateAsk) return json(400, { error: "bad" });
  const company = typeof body?.company_id === "string" && UUID.test(body.company_id) ? body.company_id : null;
  const chatIn = typeof body?.chat_id === "string" && UUID.test(body.chat_id) ? body.chat_id : null;
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 20000) : "";
  if (!token || !company || (!message && !updateAsk)) return json(400, { error: "Bad request." });
  // optional: the Hub project and tab the person is looking at (an id + tab name only; adds no access)
  const where = parseContext(body?.context);
  const effort = body?.think === true ? "high" : "medium";

  const url = env("SUPABASE_URL"), anon = env("SUPABASE_ANON_KEY");
  const h = { apikey: anon, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const rest = async (path: string, init?: RequestInit) => {
    const r = await fetch(`${url}${path}`, { ...init, headers: { ...h, ...(init?.headers ?? {}) } });
    const t = await r.text();
    if (!r.ok) { const e = new Error(`${r.status}`); (e as Error & { body: string }).body = t; throw e; }
    return t ? JSON.parse(t) : null;
  };
  const db: Db = { rpc: (fn, args) => rest(`/rest/v1/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) }) };

  // who is asking, in which company, with what access. Speed (2026-12-14): after the sign-in check everything is asked
  // at the same time (one wait instead of five or eight). Each read is the person's own (RLS), so asking early adds
  // no access: a non-member's budget or chat reads fail or come back empty, and are refused right below anyway.
  type Hist = { role: "user" | "assistant"; text: string };
  let me: { id: string }, member: { role: string; money: boolean }[], co: { name: string }[], prof: { full_name: string | null; lang: string | null }[];
  let money: boolean, budgetRows: { spent_usd: number; cap_usd: number; model: string; instructions: string }[] | null;
  let histRows: Hist[] | null = null, ownRows: unknown[] | null = null, decidedRows: { summary: string; status: string }[] = [];
  try {
    me = await rest("/auth/v1/user");
    const wantChat = chatIn && !updateAsk;
    [member, co, prof, money, budgetRows, histRows, ownRows, decidedRows] = await Promise.all([
      rest(`/rest/v1/company_members?select=role,money&company_id=eq.${company}&user_id=eq.${me.id}`),
      rest(`/rest/v1/companies?select=name&id=eq.${company}`),
      rest(`/rest/v1/profiles?select=full_name,lang&id=eq.${me.id}`),
      db.rpc("my_money", { p_company: company }).then((v) => v === true, () => false),
      db.rpc("assistant_budget", { p_company: company }).catch(() => null) as Promise<typeof budgetRows>,
      wantChat ? rest(`/rest/v1/assistant_messages?select=role,text&chat_id=eq.${chatIn}&order=id.desc&limit=30`).catch(() => null) : Promise.resolve(null),
      wantChat ? rest(`/rest/v1/assistant_chats?select=id&id=eq.${chatIn}&company_id=eq.${company}`).catch(() => null) : Promise.resolve(null),
      // the cards in this chat and what the person did with them (RLS: only their own), so the assistant knows
      wantChat ? rest(`/rest/v1/assistant_proposals?select=summary,status&chat_id=eq.${chatIn}&order=created_at&limit=40`).catch(() => []) : Promise.resolve([]),
    ]);
  } catch { return json(401, { error: "Please sign in again." }); }
  if (!member?.length) return json(403, { error: "Not allowed." });

  const ai = providerFor(env);
  if (!ai) return json(503, { error: "The assistant isn't set up yet (the AI key is missing in Supabase)." });
  if (!budgetRows?.length) return json(502, { error: "Something went wrong. Please try again." });
  const [budget] = budgetRows;
  if (Number(budget.spent_usd) >= Number(budget.cap_usd)) {
    if (updateAsk) return json(429, { error: "budget" });
    return json(429, { error: `This month's assistant budget ($${budget.cap_usd}) is used up. The owner can raise it in Settings.` });
  }

  // "Draft it for me" (client update): one short model turn, no tools, no chat saved; counted in the same budget
  if (updateAsk) {
    try {
      const out = await draftClientUpdate({ ai, db, model: budget.model, company, companyName: co[0]?.name ?? "your company", ask: updateAsk });
      if (out.usage) {
        await db.rpc("assistant_usage_add", { p_company: company, p_model: budget.model, p_in: out.usage.input + out.usage.cacheRead + out.usage.cacheWrite,
          p_out: out.usage.output, p_cost: Number(costUsd(budget.model, out.usage).toFixed(6)) });
      }
      if ("error" in out) return json(out.error === "not_allowed" ? 403 : out.error === "off" ? 404 : out.error === "failed" ? 502 : 400, { error: out.error });
      console.log(JSON.stringify({ ok: true, mode: "client_update", in: out.usage.input, out: out.usage.output }));
      return json(200, { title: out.title, body: out.body });
    } catch (e) {
      console.log(JSON.stringify({ ok: false, mode: "client_update", error: String((e as Error).message ?? e).slice(0, 200) }));
      return json(502, { error: "failed" });
    }
  }

  // the chat: continue the person's own chat (RLS: only theirs) or start one
  let chat = chatIn;
  let history: Hist[] = [];
  let decided: { summary: string; status: string }[] = [];
  if (chat) {
    if (!ownRows?.length || !histRows) return json(404, { error: "Chat not found." });
    history = histRows.reverse().filter((r) => r.text);
    decided = decidedRows ?? [];
  } else {
    chat = await db.rpc("assistant_chat_new", { p_company: company, p_title: message.slice(0, 80) }) as string;
  }
  // the question is saved while the model already starts on it (awaited before the answer is saved, so it keeps
  // its place before the answer); a failure to save it stops the answer like before
  const savedQuestion = db.rpc("assistant_chat_add", { p_chat: chat, p_role: "user", p_text: message, p_blocks: null, p_sources: [] });
  savedQuestion.catch(() => {});

  const files = {
    async text(id: string) {
      const r = await fetch(`${url}/storage/v1/object/authenticated/hub-files/${company}/${id}`, { headers: h });
      if (!r.ok) throw new Error("couldn't open the file");
      const bytes = new Uint8Array(await r.arrayBuffer());
      if (bytes.length > 50 * 1024 * 1024) throw new Error("file too large to read");
      const pdf = await getDocumentProxy(bytes);
      const { totalPages, text } = await extractText(pdf, { mergePages: true });
      return { name: id, pages: totalPages, text: String(text) };
    },
  };

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const emit = (e: Record<string, unknown>) => { try { ctl.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { /* client left */ } };
      emit({ type: "chat", id: chat });
      try {
        const today = new Date().toLocaleDateString("en-US", { timeZone: "America/Denver", weekday: "long", year: "numeric", month: "long", day: "numeric" });
        const isoDay = new Date().toLocaleDateString("en-CA", { timeZone: "America/Denver" });   // YYYY-MM-DD
        const person = prof[0]?.full_name || "a team member";
        const system = systemPrompt({ company: co[0]?.name ?? "your company", person,
          role: member[0].role, money, today, lang: prof[0]?.lang ?? "en", instructions: budget.instructions ?? "", where, decided });
        const out = await runAgent({ ai, db, files, model: budget.model, system, company, chat, history, question: message,
          emit, deadline: Date.now() + 330_000, person, today: isoDay, money: money === true, effort });
        await savedQuestion;
        for (const p of out.proposals) emit({ type: "proposal", ...(p as object) });
        await db.rpc("assistant_chat_add", { p_chat: chat, p_role: "assistant", p_text: out.text || "(no answer)", p_blocks: null, p_sources: out.sources });
        // p_in counts every input token (fresh + read from the cache + written to the cache); p_cost prices each kind
        // at its own rate (_shared/ai.ts costUsd), so the monthly cap follows what is really billed.
        const cost = Number(costUsd(budget.model, out.usage).toFixed(6));
        await db.rpc("assistant_usage_add", { p_company: company, p_model: budget.model, p_in: out.usage.input + out.usage.cacheRead + out.usage.cacheWrite,
          p_out: out.usage.output, p_cost: cost });
        // counts only in the logs: no questions, answers or names
        console.log(JSON.stringify({ ok: true, in: out.usage.input, cached: out.usage.cacheRead, cacheWrite: out.usage.cacheWrite, out: out.usage.output,
          rounds: out.rounds, effort: out.effort, sources: out.sources.length, proposals: out.proposals.length }));
        emit({ type: "done", stats: { rounds: out.rounds, effort: out.effort, in: out.usage.input, cacheRead: out.usage.cacheRead,
          cacheWrite: out.usage.cacheWrite, out: out.usage.output, cost } });
      } catch (e) {
        console.log(JSON.stringify({ ok: false, error: String((e as Error).message ?? e).slice(0, 200) }));
        emit({ type: "error", message: "Something went wrong. Please try again." });
      } finally { ctl.close(); }
    },
  });
  return new Response(stream, { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-store" } });
});
