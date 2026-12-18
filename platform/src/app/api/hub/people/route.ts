import { NextResponse, type NextRequest } from "next/server";
import { dbError, hubCtx, NO_STORE } from "@/lib/hub-api";
import { SUBS_COLL } from "@/lib/subs-core";

export const dynamic = "force-dynamic";

// The people picker of a calendar event (src/hub/invites.ts, plan docs/plans/event-invites.md, owner OK 2026-12-17):
// everyone in the company and every business on the Subcontractors page, by name. Emails and phones are NOT sent to
// the browser: only whether an email is on file. The address is looked up when the email is sent (migration 0057).
// Staff only: hubCtx refuses guests, msg_people_company and hub_read return nothing to anyone who isn't this company's staff.
type Person = { kind: "staff" | "sub"; ref: string; name: string; note: string; email: boolean };
const GROUP_NOTE: Record<string, string> = { sub: "Sub", supplier: "Supplier", pro: "Pro", agency: "Agency", crew: "Our crew" };

export async function GET(request: NextRequest) {
  const c = await hubCtx(request);
  if ("error" in c) return c.error;
  const [staffRes, subsRes] = await Promise.all([
    c.sb.rpc("msg_people_company", { p_company: c.cid }),
    c.sb.rpc("hub_read", { p_company: c.cid, p_parent: SUBS_COLL }),
  ]);
  if (staffRes.error) { console.error("people staff", staffRes.error.code); return dbError(staffRes.error); }
  if (subsRes.error) { console.error("people subs", subsRes.error.code); return dbError(subsRes.error); }
  const people: Person[] = [{ kind: "staff", ref: c.ctx.userId, name: c.ctx.name || "Me", note: "Our team", email: !!c.ctx.email }];
  for (const s of (staffRes.data ?? []) as { id: string; name: string }[]) {
    if (s.id && s.id !== c.ctx.userId) people.push({ kind: "staff", ref: s.id, name: String(s.name || "Member").slice(0, 200), note: "Our team", email: true });
  }
  for (const r of (subsRes.data ?? []) as { doc_id: string; data: Record<string, unknown> | null }[]) {
    const d = r.data ?? {};
    const emails = Array.isArray(d.emails) ? d.emails as { address?: unknown }[] : [];
    const trade = typeof d.trade === "string" ? d.trade : "";
    const group = typeof d.group === "string" ? d.group : "sub";
    people.push({ kind: "sub", ref: r.doc_id, name: String(d.name ?? r.doc_id).slice(0, 200), note: [GROUP_NOTE[group] ?? "Sub", trade].filter(Boolean).join(" · ").slice(0, 120),
      email: d.noEventEmails !== true && typeof emails[0]?.address === "string" && /@/.test(emails[0].address as string) });
  }
  people.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "staff" ? -1 : 1));
  return NextResponse.json({ people }, { headers: NO_STORE });
}
