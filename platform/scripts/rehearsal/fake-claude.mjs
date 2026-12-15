// Rehearsal only: a scripted stand-in for the AI provider's Messages API, so the assistant can be tested end to end
// with no API key, no cost and no company data leaving the machine. It speaks the same streaming format as the real API.
// Every request body is appended to $REHEARSAL_DIR/fake-claude.jsonl so tests can check exactly what reached the "model".
//   node scripts/rehearsal/fake-claude.mjs [port]
// Scripts (the person's question decides what the fake does):
//   "READ <path>"       → get_records on <path>, then answers "RESULT: <what the tool returned>"
//   "SEARCH <words>"    → search, then answers "RESULT: <what the tool returned>"
//   "SUGGEST <path> <field>=<value>" → reads <path>, suggests the change, then answers "Suggested."
//   "ADD <project id> <collection> <title>" → add_record (a new punch item, event, … with that title), then "Suggested."
//   "LOOKUP <tool> [json]" → one of the fast lookups (unpaid_bills, billed_not_funded, money_summary, week_schedule)
//                         with that input, then answers "RESULT: <what the tool returned>"
//   anything else       → "Hello from the rehearsal model."
import http from "node:http";
import fs from "node:fs";
const PORT = Number(process.argv[2] || 54398);
const LOG = (process.env.REHEARSAL_DIR || "/tmp") + "/fake-claude.jsonl";

// The translator (supabase/functions/translate): answers the JSON it asks for. Each text comes back as
// "[EN] <text>" / "[ES] <text>" (target language), so tests can tell a translation from the original; a text with the
// word "tabla" also gets one unsure phrase.
function translation(j) {
  const msg = j.messages.at(-1);
  const q = typeof msg.content === "string" ? msg.content : msg.content.find((b) => b.type === "text").text;
  const target = /into Spanish/.test(q) ? "es" : "en";
  let texts = [];
  try { texts = JSON.parse(q.slice(q.indexOf("\n") + 1)); } catch { /* answer nothing */ }
  const items = texts.map((x) => ({ id: x.id, from: target === "en" ? "es" : "en", text: `[${target.toUpperCase()}] ${x.text}`,
    unsure: /tabla/i.test(x.text) ? [{ phrase: "la tabla", options: ["the board", "the drywall sheet"] }] : [] }));
  return [{ type: "text", text: JSON.stringify({ items }) }];
}
// The 3D walkthrough builder (supabase/functions/walkthrough): answers the JSON it asks for, from the sheet's own text.
// A sheet whose title says "<X> FLOOR PLAN" is level "<X> Floor"; ALL-CAPS words are rooms (BATH and KITCHEN tile, the
// rest oak); "UP" marks the foot of a stair going up 12 ft along -z; BEDROOM gets a bed, LIVING a sofa, DINING a table.
// A sheet with the word EXPENSIVE reports 3 million input tokens, so the $10-per-build stop can be tested.
const isWalkthrough = (j) => Array.isArray(j.system) && /^You help a construction company turn an architect's plan set/.test(j.system[0]?.text ?? "");
function walkthrough(j) {
  const msg = j.messages.at(-1), q = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  if (/^The spec book/.test(q)) {
    const finishes = /KITCHEN[^\n]{0,80}TILE/i.test(q) ? [{ room: "Kitchen", floor: "tile", fixtures: [] }] : [];
    return { text: JSON.stringify({ finishes, notes: ["Spec book read (rehearsal model)"] }), expensive: false };
  }
  let texts = [];
  try { texts = JSON.parse(q.slice(q.indexOf("\n[") + 1)); } catch { /* none */ }
  const title = texts.find((t) => /FLOOR PLAN/.test(t[1]));
  if (!title) return { text: JSON.stringify({ floor_plan: false, level: null, rooms: [], stairs: [], furniture: [], notes: ["Not a floor plan"] }), expensive: /EXPENSIVE/.test(q) };
  const level = title[1].replace(/\s*FLOOR PLAN.*$/, "").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) + " Floor";
  const skip = /PLAN|SCALE|SHEET|NORTH|^UP$|^DN$|EXPENSIVE|REHEARSAL|^A\d/;
  const rooms = texts.filter((t) => /^[A-Z][A-Z ]{2,19}$/.test(t[1]) && !skip.test(t[1]))
    .map((t) => ({ i: t[0], name: t[1].toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()), floor: /BATH|KITCHEN/.test(t[1]) ? "tile" : "oak" }));
  const up = texts.find((t) => t[1] === "UP");
  const stairs = up ? [{ a: [up[2], up[3]], b: [up[2], up[3] - 12], w: 3.5, to_level: null, dir: "up" }] : [];
  const FURN = { BEDROOM: "bed", LIVING: "sofa", DINING: "dining" };
  const furniture = texts.filter((t) => FURN[t[1]]).map((t) => ({ type: FURN[t[1]], room_i: t[0] }));
  return { text: JSON.stringify({ floor_plan: true, level, elevation_ft: null, ceiling_ft: 9, rooms, stairs, furniture, notes: [] }), expensive: /EXPENSIVE/.test(q) };
}
const isTranslator = (j) => Array.isArray(j.system) && /^You translate short notes/.test(j.system[0]?.text ?? "");
// "Draft it for me" on client updates (supabase/functions/assistant/update.ts): answers {title, body} built only from
// the "work:" lines it was given, so a test can see exactly what reached the model.
const isClientUpdate = (j) => Array.isArray(j.system) && /^You write short progress updates/.test(j.system[0]?.text ?? "");
function clientUpdate(j) {
  const msg = j.messages.at(-1), q = typeof msg.content === "string" ? msg.content : msg.content.map((b) => b.text ?? "").join("\n");
  const work = [...q.matchAll(/^ {2}work: (.+)$/gm)].map((m) => m[1]);
  const es = /Write in Spanish/.test(j.system[0].text);
  return [{ type: "text", text: JSON.stringify({ title: es ? "Avance de la semana (ensayo)" : "This week on site (rehearsal)",
    body: work.map((w) => "- " + w).join("\n") || "-" }) }];
}

function plan(messages) {
  // the latest question (a user turn with plain text) and the tool results since then
  let qi = messages.length - 1;
  while (qi >= 0 && !(messages[qi].role === "user" && (typeof messages[qi].content === "string" || messages[qi].content.some?.((b) => b.type === "text")))) qi--;
  const q = typeof messages[qi].content === "string" ? messages[qi].content : messages[qi].content.find((b) => b.type === "text").text;
  const results = messages.slice(qi + 1).filter((m) => m.role === "user").flatMap((m) => m.content).filter((b) => b.type === "tool_result");
  const last = results.at(-1);
  const lastText = last ? (typeof last.content === "string" ? last.content : JSON.stringify(last.content)) : "";
  let m;
  if ((m = q.match(/^READ (\S+)/))) {
    return results.length ? [{ type: "text", text: "RESULT: " + lastText }] : [{ type: "tool_use", name: "get_records", input: { paths: [m[1]] } }];
  }
  if ((m = q.match(/^SEARCH (.+)/))) {
    return results.length ? [{ type: "text", text: "RESULT: " + lastText }] : [{ type: "tool_use", name: "search", input: { query: m[1] } }];
  }
  if ((m = q.match(/^SUGGEST (\S+) (\w+)=(\S+)/))) {
    if (results.length === 0) return [{ type: "text", text: "Let me check that record." }, { type: "tool_use", name: "get_records", input: { paths: [m[1]] } }];
    if (results.length === 1) return [{ type: "tool_use", name: "suggest_change", input: { path: m[1], op: "merge", data: { [m[2]]: m[3] },
      summary: `Set ${m[2]} to ${m[3]}`, reason: "Rehearsal test suggestion", source: "rehearsal" } }];
    return [{ type: "text", text: last.is_error ? "FAILED: " + lastText : "Suggested." }];
  }
  if ((m = q.match(/^ADD (\S+) (\w+) (.+)/))) {
    if (results.length === 0) return [{ type: "tool_use", name: "add_record", input: { project_id: m[1], collection: m[2],
      fields: m[2] === "phases" ? { name: m[3] } : { title: m[3] }, summary: `Add ${m[2]}: ${m[3]}`, reason: "Rehearsal test draft" } }];
    return [{ type: "text", text: last.is_error ? "FAILED: " + lastText : "Suggested." }];
  }
  if ((m = q.match(/^LOOKUP (\w+)\s*(.*)$/s))) {
    let input = {}; try { input = m[2].trim() ? JSON.parse(m[2]) : {}; } catch { /* empty input */ }
    return results.length ? [{ type: "text", text: "RESULT: " + lastText }] : [{ type: "tool_use", name: m[1], input }];
  }
  return [{ type: "text", text: "Hello from the rehearsal model." }];
}

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) { res.writeHead(404); return res.end(); }
    const j = JSON.parse(body);
    fs.appendFileSync(LOG, JSON.stringify(j) + "\n");
    const wt = isWalkthrough(j) ? walkthrough(j) : null;
    const blocks = wt ? [{ type: "text", text: wt.text }] : isTranslator(j) ? translation(j) : isClientUpdate(j) ? clientUpdate(j) : plan(j.messages);
    res.writeHead(200, { "Content-Type": "text/event-stream", "request-id": "req_fake" });
    const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    ev("message_start", { message: { id: "msg_fake", type: "message", role: "assistant", model: j.model, content: [], stop_reason: null, stop_sequence: null,
      usage: { input_tokens: wt && wt.expensive ? 3000000 : 1000, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } });
    blocks.forEach((b, index) => {
      if (b.type === "text") {
        ev("content_block_start", { index, content_block: { type: "text", text: "" } });
        for (const part of b.text.match(/[\s\S]{1,40}/g) ?? [""]) ev("content_block_delta", { index, delta: { type: "text_delta", text: part } });
      } else {
        ev("content_block_start", { index, content_block: { type: "tool_use", id: "toolu_" + Math.random().toString(36).slice(2), name: b.name, input: {} } });
        ev("content_block_delta", { index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
      }
      ev("content_block_stop", { index });
    });
    ev("message_delta", { delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 50 } });
    ev("message_stop", {});
    res.end();
  });
}).listen(PORT, "127.0.0.1", () => console.log("fake model on " + PORT));
