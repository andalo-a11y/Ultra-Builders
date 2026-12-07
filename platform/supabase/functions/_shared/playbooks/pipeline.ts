// The Unpaid bills run, wired end to end with injected dependencies (the Edge Function worker supplies real ones;
// tests supply a fake mailbox, a stub AI and fake accounting). No database, no network in here.
import { collect, dedupeByHash, windows } from "../connectors/mail/collect.ts";
import type { MailSource } from "../connectors/mail/types.ts";
import { buildExtractRequest, parseExtractTurn, type ExtractRequest } from "./extract.ts";
import { pushText, runUnpaidBills } from "./unpaid-bills.ts";
import { budgetLeft, finishRun, type RunVerdict, type StepResult } from "./run.ts";
import type { AcctBill, AcctPayment, CompanyRules, Confirmation, DocFinding, Ignore, ListRow, RunOutput, Suppression } from "./types.ts";

export interface PipelineDeps {
  mail: MailSource[];
  accounting: { bills(): Promise<AcctBill[]>; payments(): Promise<AcctPayment[]>; deleted(): Promise<AcctBill[]> };
  readText(bytes: Uint8Array, fileName: string): Promise<string | null>;        // PDF/image → text (null = can't)
  callModel(req: ExtractRequest): Promise<{ content: unknown[]; costCents: number }>;
  nonce(): string;                                                              // crypto-random per call
  state: { lastSuccessEnd: string | null; list: ListRow[]; ignores: Ignore[]; suppressions: Suppression[]; confirmations: Confirmation[]; dismissedChores?: { key: string; text: string }[] };
}
export interface PipelineOpts { today: string; nowIso: string; rules: CompanyRules; intake: string | null; skipSenders: string[]; firstRunOfWeek: boolean; backfillFrom: string; costCapCents: number; estCentsPerDoc: number }

export async function runUnpaidBillsPipeline(d: PipelineDeps, o: PipelineOpts): Promise<{ out: RunOutput; verdict: RunVerdict & { limits: string[] }; push: string | null; docs: DocFinding[] }> {
  const steps: StepResult[] = [];
  // 1. mail
  const w = windows(o.today, d.state.lastSuccessEnd, o.firstRunOfWeek, o.backfillFrom);
  const c = await collect(d.mail, w, { intake: o.intake, skipSenders: o.skipSenders });
  steps.push({ step: "mail", capability: "mail.read", ok: true, gaps: c.gaps, itemsRead: c.counts.messages, costCents: 0, required: true });
  const limits = [...c.limits];
  // 2. download, drop byte-identical copies
  // (keyed by position: dedupeByHash returns copies, so object keys would not match)
  const bytesAt: Uint8Array[] = [];
  const dl = await dedupeByHash(c.toRead.map((t, i) => ({ ...t, i })), async (t) => (bytesAt[t.i] = await t.source.getAttachment(t.message.providerMessageId, t.attachment)));
  // 3. read each document (AI reads; code decides)
  const docs: DocFinding[] = [];
  let spent = 0; const readGaps: string[] = [];
  for (const t of dl.keep) {
    const base = { id: t.sha256, messageId: t.message.internetMessageId ?? t.message.providerMessageId, receivedAt: t.message.receivedAt, folder: t.message.folderRole, fileName: t.attachment.filename };
    if (!budgetLeft(spent, o.costCapCents, o.estCentsPerDoc)) { readGaps.push(`cost cap reached; ${t.attachment.filename} left for next run`); continue; }
    const text = await d.readText(bytesAt[t.i], t.attachment.filename);
    if (!text) { docs.push({ ...base, kind: "unreadable", vendor: null, ref: null, invoiceDate: null, amountCents: null, unreadableReason: "no readable text" }); continue; }
    try {
      const r = await d.callModel(buildExtractRequest({ fileName: t.attachment.filename, from: t.message.from?.address ?? "", subject: t.message.subject, text }, d.nonce()));
      spent += r.costCents;
      const f = parseExtractTurn(r.content, base);
      docs.push({ ...f, forwardedToIntakeAt: t.forwardedToIntakeAt });
    } catch (e) {
      readGaps.push(`reading ${t.attachment.filename} failed (${e instanceof Error ? e.message.slice(0, 80) : "error"})`);
    }
  }
  steps.push({ step: "read documents", capability: null, ok: true, gaps: readGaps, itemsRead: docs.length, costCents: spent, required: true });
  // 4. accounting
  let bills: AcctBill[] = [], payments: AcctPayment[] = [], deleted: AcctBill[] = [];
  try {
    [bills, payments, deleted] = await Promise.all([d.accounting.bills(), d.accounting.payments(), d.accounting.deleted()]);
    steps.push({ step: "accounting", capability: "accounting.read", ok: true, gaps: [], itemsRead: bills.length + payments.length, costCents: 0, required: true });
  } catch (e) {
    steps.push({ step: "accounting", capability: "accounting.read", ok: false, gaps: [e instanceof Error ? e.message.slice(0, 120) : "error"], itemsRead: 0, costCents: 0, required: true });
  }
  const verdictSoFar = finishRun(steps);
  // 5. engine — only with accounting data (without it, "not in QuickBooks" would be false alarms)
  const out: RunOutput = verdictSoFar.status === "failed"
    ? { cards: [], chores: [], outcomes: {}, counts: { docs: docs.length, invoices: 0, matched: 0, notInAcct: 0, cards: 0, chores: 0 }, rejected: [] }
    : runUnpaidBills({ today: o.today, lastRunAt: d.state.lastSuccessEnd, rules: o.rules, docs, bills, payments,
        confirmations: d.state.confirmations, list: d.state.list, ignores: d.state.ignores, suppressions: d.state.suppressions,
        deletedBills: deleted, dismissedChores: d.state.dismissedChores });
  const verdict = finishRun([...steps, ...(out.rejected.length ? [{ step: "data checks", capability: null, ok: true, gaps: out.rejected.map((r) => `${r.id}: ${r.why}`), itemsRead: 0, costCents: 0, required: false }] : [])]);
  return { out, verdict: { ...verdict, limits }, push: verdict.status === "failed" ? `Unpaid bills didn't finish: ${verdict.gaps[0] ?? "error"}` : pushText(out), docs };
}
