import { test } from "node:test";
import assert from "node:assert/strict";
import { gmailFolder, gmailQuery, normalizeGmail } from "./gmail.ts";
import { graphSearch, normalizeGraph, isConfirmationSubject } from "./graph.ts";
import { parseAddr, parseAddrList, worthOpening } from "./common.ts";
import { collect, dedupeByHash, windows } from "./collect.ts";
import type { MailMessageMeta, MailSource, Sweep } from "./types.ts";

test("addresses: names, lists with quoted commas, control characters stripped", () => {
  assert.deepEqual(parseAddr('"Peak, Plumbing" <AR@Peak.com>'), { name: "Peak, Plumbing", address: "ar@peak.com" });
  assert.equal(parseAddrList('"A, B" <a@x.com>, c@y.com').length, 2);
  assert.equal(parseAddr("Evil\r\nBcc: x@y.z <e@v.il>")?.address, "e@v.il");
});

test("gmail: folders, headers, attachments incl. nested parts and inline logos", () => {
  assert.equal(gmailFolder(["TRASH", "INBOX"]), "trash");
  assert.equal(gmailFolder(["SENT"]), "sent");
  const m = normalizeGmail({
    id: "g1", threadId: "t1", labelIds: ["INBOX"], snippet: "Invoice attached", internalDate: "1796500000000",
    payload: { headers: [{ name: "From", value: "Peak <ar@peak.com>" }, { name: "To", value: "office@ultra.test" }, { name: "Subject", value: "Invoice 1001" }, { name: "Message-ID", value: "<abc@peak.com>" }],
      parts: [{ mimeType: "multipart/related", parts: [
        { filename: "image001.png", mimeType: "image/png", headers: [{ name: "Content-ID", value: "<logo>" }], body: { attachmentId: "a1", size: 4000 } },
        { filename: "INV-1001.pdf", mimeType: "application/pdf", headers: [{ name: "Content-Disposition", value: "attachment" }], body: { attachmentId: "a2", size: 90000 } },
      ] }] },
  });
  assert.equal(m.internetMessageId, "<abc@peak.com>");
  assert.equal(m.attachments.length, 2);
  assert.equal(m.attachments[0].kind, "inline");
  assert.equal(worthOpening(m.attachments[0]), false);
  assert.equal(worthOpening(m.attachments[1]), true);
});

test("gmail queries: RUNBOOK wording, date window, confirmations in:anywhere, intake address quoted", () => {
  assert.match(gmailQuery("confirmations", "2026-12-03")!, /^in:anywhere .* after:2026\/12\/03$/);
  assert.match(gmailQuery("invoices", "2026-12-03")!, /-subject:"has been paid"/);
  assert.equal(gmailQuery("intake_forwards", "2026-10-23", null), null);
  assert.equal(gmailQuery("intake_forwards", "2026-10-23", 'x" OR in:anywhere "@q.com'), 'to:"x OR in:anywhere @q.com" has:attachment after:2026/10/23');
});

test("graph: folders from well-known ids, reference attachments become links, webLink host checked", () => {
  const wk = { inbox: "F1", deleteditems: "F2", junkemail: "F3", sentitems: "F4" };
  const m = normalizeGraph({
    id: "o1", internetMessageId: "<x@y>", conversationId: "c1", subject: "Pay App 5", parentFolderId: "F2", receivedDateTime: "2026-12-05T10:00:00Z",
    from: { emailAddress: { name: "San Juan", address: "Billing@SJ.com" } }, webLink: "https://evil.example/owa",
    attachments: [{ "@odata.type": "#microsoft.graph.referenceAttachment", id: "r1", name: "Plans.pdf", sourceUrl: "https://contoso.sharepoint.com/x" },
      { "@odata.type": "#microsoft.graph.fileAttachment", id: "f1", name: "PayApp5.pdf", contentType: "application/pdf", size: 120000 }],
  }, wk);
  assert.equal(m.folderRole, "trash");
  assert.equal(m.from?.address, "billing@sj.com");
  assert.equal(m.attachments[0].kind, "link");
  assert.equal(m.webLink, null);
  assert.deepEqual(graphSearch("confirmations")!.folders, ["inbox", "junkemail", "deleteditems", "recoverableitemsdeletions"]);
  assert.ok(isConfirmationSubject("Payment confirmation for INV 1001"));
});

test("windows: last success − 3 days; 14 days first run of week; intake 45; backfill on first run", () => {
  assert.deepEqual(windows("2026-12-07", "2026-12-06T16:35:00Z", false, "2026-08-01"), { sweep: "2026-12-03", intake: "2026-10-23", confirmations: "2026-12-03" });
  assert.equal(windows("2026-12-07", "2026-12-06T16:35:00Z", true, "2026-08-01").sweep, "2026-11-23");
  assert.equal(windows("2026-12-07", null, false, "2026-08-01").sweep, "2026-08-01");
});

function fake(provider: MailSource["provider"], bySweep: Partial<Record<Sweep, MailMessageMeta[][]>>, fail: Sweep[] = []): MailSource {
  return {
    provider,
    async search(sweep, _since, token) {
      if (fail.includes(sweep)) throw new Error("rate limited");
      const pages = bySweep[sweep] ?? [[]];
      const i = token ? Number(token) : 0;
      return { items: pages[i] ?? [], next: i + 1 < pages.length ? String(i + 1) : undefined };
    },
    async getBodyHtml() { return ""; },
    async getAttachment() { return new Uint8Array(); },
  };
}
const msg = (o: Partial<MailMessageMeta>): MailMessageMeta => ({
  provider: "gmail", providerMessageId: "m", internetMessageId: "<m>", threadKey: null, folderRole: "inbox",
  from: { name: null, address: "ar@peak.com" }, to: [], cc: [], subject: "Invoice", snippet: "", receivedAt: "2026-12-05T00:00:00Z",
  attachments: [{ providerAttachmentId: "a", filename: "INV-1.pdf", mimeType: "application/pdf", sizeBytes: 1000, kind: "file" }], webLink: null, ...o,
});

test("collect: all pages, dedupe across sweeps and mailboxes, intake forwards dated, skips logged, gaps reported", async () => {
  const intakeFwd = msg({ internetMessageId: "<fwd>", to: [{ name: null, address: "bills@intake.test" }], receivedAt: "2026-12-02T00:00:00Z", from: { name: null, address: "office@ultra.test" } });
  const gmail = fake("gmail", {
    invoices: [[msg({})], [msg({ internetMessageId: "<p2>", attachments: [{ providerAttachmentId: "b", filename: "INV-2.pdf", mimeType: "application/pdf", sizeBytes: 2000, kind: "file" }] })]],
    pay_apps: [[msg({})]], // same message again → deduped
    intake_forwards: [[intakeFwd]],
    pdf_attachments: [[msg({ internetMessageId: "<bfs>", from: { name: null, address: "statements@bldr.com" } })]],
  });
  const outlook = fake("graph", { invoices: [[msg({ provider: "graph", internetMessageId: "<m>" })]] }, ["confirmations"]);
  const c = await collect([gmail, outlook], windows("2026-12-07", "2026-12-06T16:35:00Z", false, "2026-08-01"),
    { intake: "bills@intake.test", skipSenders: ["bldr.com"] });
  const names = c.toRead.map((t) => t.attachment.filename).sort();
  assert.deepEqual(names, ["INV-1.pdf", "INV-1.pdf", "INV-2.pdf"]); // vendor's email + the office's forward to intake
  const same = new TextEncoder().encode("%PDF same bytes");
  const d = await dedupeByHash(c.toRead, async (t) => t.attachment.filename === "INV-1.pdf" ? same : new TextEncoder().encode("other"));
  assert.equal(d.keep.length, 2);
  assert.equal(d.dropped, 1);
  assert.equal(c.toRead.find((t) => t.attachment.filename === "INV-1.pdf")!.forwardedToIntakeAt, "2026-12-02T00:00:00Z");
  assert.ok(c.skipped.some((s) => s.reason.includes("leave-off")));
  assert.ok(c.gaps.some((g) => g.includes("graph: confirmations search failed")));
  assert.ok(c.limits.some((g) => g.includes("Spam"))); assert.ok(!c.gaps.some((g) => g.includes("Spam"))); // a permanent limit must not hold the window forever
});

import { senderAuthPassed } from "./common.ts";
test("sender authentication: only the provider's topmost header counts; DMARC must pass and align with From", () => {
  const gm = "mx.google.com; dkim=pass header.i=@docusign.net; spf=pass smtp.mailfrom=bounce@docusign.net; dmarc=pass (p=REJECT) header.from=docusign.net";
  assert.equal(senderAuthPassed([gm], "dse@docusign.net"), true);
  assert.equal(senderAuthPassed(["mx.google.com; dmarc=fail header.from=docusign.net", gm], "dse@docusign.net"), false); // forged header lower down ignored
  assert.equal(senderAuthPassed([gm], "dse@evil.test"), false);
  assert.equal(senderAuthPassed([], "dse@docusign.net"), null);
});
