// Run the Unpaid bills sweeps over every connected mailbox and decide what to read (spec §2–§3 steps 3–4).
// Provider-neutral: works the same for Gmail, Outlook and the forwarding address.
import type { MailAttachmentMeta, MailMessageMeta, MailSource, Sweep } from "./types.ts";
import { sentToIntake, worthOpening } from "./common.ts";

export interface Windows { sweep: string; intake: string; confirmations: string } // ISO starts
export interface ToRead { source: MailSource; message: MailMessageMeta; attachment: MailAttachmentMeta; forwardedToIntakeAt: string | null }
export interface Collected {
  toRead: ToRead[];                       // attachments to classify (deduped across mailboxes and forwards)
  confirmations: { source: MailSource; message: MailMessageMeta }[];
  intakeForwards: Map<string, string>;    // attachment filename|size → earliest forward date
  skipped: { reason: string; message: MailMessageMeta; filename: string }[];
  gaps: string[];                         // coverage the run could not get (shown in the run log, never silent)
  limits: string[];                       // permanent provider limits (e.g. Gmail Spam): logged, but never hold the window
  counts: { messages: number; attachmentsFound: number; attachmentsToRead: number };
}

/** Compute the windows: last successful run end − 3 days; 14 days on the first run of a week; intake 45 days. */
export function windows(today: string, lastSuccessEnd: string | null, firstRunOfWeek: boolean, backfillFrom: string): Windows {
  const minus = (iso: string, d: number) => new Date(Date.parse(iso.slice(0, 10) + "T00:00:00Z") - d * 86_400_000).toISOString().slice(0, 10);
  const sweep = !lastSuccessEnd ? backfillFrom : firstRunOfWeek ? minus(today, 14) : minus(lastSuccessEnd, 3);
  return { sweep, intake: minus(today, 45), confirmations: !lastSuccessEnd ? backfillFrom : minus(lastSuccessEnd, 3) };
}

/** After download, drop files whose bytes were already read (forwards and re-sends are byte-identical copies). We do
 *  not dedupe by name+size before download: two different invoices can share both, and missing one is worse than
 *  downloading twice. */
export async function dedupeByHash<T>(items: T[], bytes: (t: T) => Promise<Uint8Array>): Promise<{ keep: (T & { sha256: string })[]; dropped: number }> {
  const seen = new Set<string>();
  const keep: (T & { sha256: string })[] = [];
  let dropped = 0;
  for (const it of items) {
    const b = await bytes(it);
    const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b as Uint8Array<ArrayBuffer>))).map((x) => x.toString(16).padStart(2, "0")).join("");
    if (seen.has(h)) { dropped++; continue; }
    seen.add(h);
    keep.push({ ...it, sha256: h });
  }
  return { keep, dropped };
}

export async function collect(sources: MailSource[], w: Windows, opts: { intake: string | null; skipSenders: string[]; maxPages?: number }): Promise<Collected> {
  const out: Collected = { toRead: [], confirmations: [], intakeForwards: new Map(), skipped: [], gaps: [], limits: [], counts: { messages: 0, attachmentsFound: 0, attachmentsToRead: 0 } };
  const seenMsg = new Set<string>();
  const skip = opts.skipSenders.map((s) => s.toLowerCase());
  const maxPages = opts.maxPages ?? 50;

  async function all(src: MailSource, sweep: Sweep, since: string): Promise<MailMessageMeta[]> {
    const items: MailMessageMeta[] = [];
    let token: string | undefined;
    for (let page = 0; page < maxPages; page++) {
      try {
        const r = await src.search(sweep, since, token);
        items.push(...r.items);
        if (!r.next) return items;
        token = r.next;
      } catch (e) {
        out.gaps.push(`${src.provider}: ${sweep} search failed (${e instanceof Error ? e.message.slice(0, 120) : "error"})`);
        return items;
      }
    }
    out.gaps.push(`${src.provider}: ${sweep} had more than ${maxPages} pages; the rest will be read next run`);
    return items;
  }

  for (const src of sources) {
    // intake forwards first, so documents found below know they were forwarded
    for (const m of await all(src, "intake_forwards", w.intake)) {
      if (!sentToIntake(m.to, m.cc, opts.intake)) continue;
      for (const a of m.attachments) {
        // Provisional link by name+size; the worker confirms it by sha256 after download before saying "forwarded".
        const k = `${a.filename.toLowerCase()}|${a.sizeBytes}`;
        const prev = out.intakeForwards.get(k);
        if (!prev || m.receivedAt < prev) out.intakeForwards.set(k, m.receivedAt);
      }
    }
    for (const sweep of ["invoices", "pay_apps", "pdf_attachments", "intake_forwards"] as Sweep[]) {
      const since = sweep === "intake_forwards" ? w.intake : w.sweep;
      for (const m of await all(src, sweep, since)) {
        const mk = m.internetMessageId ?? `${src.provider}:${m.providerMessageId}`;
        if (seenMsg.has(mk)) continue;
        seenMsg.add(mk);
        out.counts.messages++;
        const from = m.from?.address ?? "";
        const skipSender = skip.some((s) => from === s || from.endsWith("@" + s.replace(/^@/, "")));
        for (const a of m.attachments) {
          out.counts.attachmentsFound++;
          if (skipSender) { out.skipped.push({ reason: "sender is on the leave-off list", message: m, filename: a.filename }); continue; }
          if (!worthOpening(a)) { out.skipped.push({ reason: "logo or signature image", message: m, filename: a.filename }); continue; }
          // No name+size dedupe here (review 2026-12-07): billing systems send "Invoice.pdf" at identical sizes for
          // different invoices. The same message is already skipped above; byte-identical copies go in dedupeByHash.
          out.toRead.push({ source: src, message: m, attachment: a,
            forwardedToIntakeAt: out.intakeForwards.get(`${a.filename.toLowerCase()}|${a.sizeBytes}`) ?? null });
        }
      }
    }
    for (const m of await all(src, "confirmations", w.confirmations)) {
      const mk = `conf:${m.internetMessageId ?? m.providerMessageId}`;
      if (seenMsg.has(mk)) continue;
      seenMsg.add(mk);
      out.confirmations.push({ source: src, message: m });
    }
    if (src.provider === "gmail") out.limits.push("gmail: the Spam folder can't be read by apps; confirmations there are missed");
  }
  out.counts.attachmentsToRead = out.toRead.length;
  return out;
}
