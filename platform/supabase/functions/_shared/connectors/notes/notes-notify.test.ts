import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksToText, normalizeNotionPage, proposeImport, suggestMapping } from "./notion.ts";
import { buildChatPayload, checkWebhookUrl, slackEscape } from "../notify/chat.ts";

const page = (title: string, o: Record<string, unknown> = {}) => ({ object: "page", id: "p-" + title, url: "https://www.notion.so/x-" + title, last_edited_time: "2026-12-01T00:00:00Z",
  properties: { Name: { type: "title", title: [{ plain_text: title }] }, Status: { type: "status", status: { name: "Open" } },
    "Due Date": { type: "date", date: { start: "2026-12-15" } }, Assigned: { type: "people", people: [{ name: "Nick" }] },
    Job: { type: "select", select: { name: "225 N Willow" } }, Done: { type: "checkbox", checkbox: false }, Rel: { type: "relation", relation: [{ id: "z" }] }, ...o } });

test("Notion pages → records; archived skipped; foreign URLs dropped; unknown types null", () => {
  const r = normalizeNotionPage(page("Tile selection"))!;
  assert.equal(r.title, "Tile selection"); assert.equal(r.props.Rel, null); assert.deepEqual(r.props.Assigned, ["Nick"]);
  assert.equal(normalizeNotionPage({ ...page("x"), archived: true }), null);
  assert.equal(normalizeNotionPage({ ...page("x"), url: "https://evil.example/x" })!.url, null);
});

test("Notion import: mapping suggested from column names; proposals keep the link back", () => {
  const recs = [normalizeNotionPage(page("A"))!, normalizeNotionPage(page("B"))!];
  const map = suggestMapping(recs);
  assert.deepEqual(map, { title: "Name", status: "Status", due: "Due Date", assignee: "Assigned", project: "Job", done: "Done" });
  const p = proposeImport(recs, map)[0];
  assert.equal(p.project, "225 N Willow"); assert.equal(p.sourceUrl, "https://www.notion.so/x-A"); assert.equal(p.done, false);
  assert.equal(blocksToText([{ type: "heading_2", heading_2: { rich_text: [{ plain_text: "Punch" }] } }, { type: "to_do", to_do: { checked: true, rich_text: [{ plain_text: "Caulk" }] } }]), "# Punch\n[x] Caulk");
});

test("Slack/Teams: only real webhook hosts; no pings or injected links", () => {
  assert.equal(checkWebhookUrl("https://hooks.slack.com/services/T0/B0/xyz"), "slack");
  assert.equal(checkWebhookUrl("https://acme.webhook.office.com/webhookb2/abc"), "teams");
  for (const bad of ["http://hooks.slack.com/services/x", "https://hooks.slack.com.evil.com/services/x", "https://169.254.169.254/latest", "https://u:p@hooks.slack.com/services/x", "https://hooks.slack.com:8443/services/x"])
    assert.equal(checkWebhookUrl(bad), null, bad);
  assert.equal(slackEscape("<!channel> @here <https://evil|click>"), "&lt;!channel&gt; @​here &lt;https://evil|click&gt;");
  const p = buildChatPayload("slack", { title: "Morning brief", lines: ["Pay <https://evil|here>"], link: "https://evil.example/x" }, "https://app.example") as { blocks: unknown[] };
  assert.equal(p.blocks.length, 1); // foreign link dropped
});

import { csvSafe, normalizeAirtable, normalizeSheet } from "./records.ts";
test("Airtable and Sheets rows import through the same mapping; ids checked; formulas neutralized on export", () => {
  const a = normalizeAirtable({ id: "recABCDEFGHIJKLMN", createdTime: "2026-12-01T00:00:00Z", fields: { Item: "Tile", Status: { name: "Open" }, Owner: [{ name: "Nick" }], Photo: [{ url: "x" }] } },
    "appABCDEFGHIJKLMN", "tblABCDEFGHIJKLMN", "Item")!;
  assert.equal(a.title, "Tile"); assert.equal(a.props.Status, "Open"); assert.deepEqual(a.props.Owner, ["Nick"]);
  assert.equal(normalizeAirtable({ id: "rec1", fields: {} }, "app../x", "tbl", "Item"), null);
  const rows = normalizeSheet([["Item", "Status", "Status", "Due"], ["Tile", "Open", "x", "2026-12-15"], [], ["=HYPERLINK(\"http://evil\")", "Done", "", ""]], "https://docs.google.com/spreadsheets/d/1/edit");
  assert.equal(rows.length, 2); assert.equal(rows[0].props["Status (2)"], "x"); assert.equal(rows[0].id, "row:2");
  assert.equal(csvSafe("=HYPERLINK(1)"), "'=HYPERLINK(1)"); assert.equal(csvSafe("Tile"), "Tile");
  assert.equal(normalizeSheet([["A"], ["b"]], "https://evil.example/x")[0].url, null);
});
