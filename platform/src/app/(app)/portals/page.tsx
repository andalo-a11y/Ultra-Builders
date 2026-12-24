import { notFound } from "next/navigation";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import { supabaseServer } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import type { Kind, Mode, Screen } from "@/lib/portals";
import PortalsClient, { type ContactRow, type PortalRow, type ProjectRow } from "./PortalsClient";
import "./portals.css";

export async function generateMetadata() { return { title: (await getT())("portals.title") }; }

// Portals (owner decisions 2026-12-07; design docs/design/portals.html; migration 0024). Owner, admin and office:
// one portal per client, sub or architect, across their projects; which Hub screens, items and details they get.
// The database decides everything again on every read; this page only shows and passes the choices.
export default async function Portals({ searchParams }: { searchParams: Promise<{ project?: string; portal?: string; new?: string }> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) notFound();
  const cid = ctx.active.id;
  const sb = await supabaseServer();
  const [{ data: contacts }, { data: portals }, { data: pp }, { data: screens }, { data: users }, { data: projects }, { data: co }, ready, journal] = await Promise.all([
    sb.from("contacts").select("id, name, org, kind, trade, email, phone").eq("company_id", cid).order("name"),
    sb.from("portals").select("id, contact_id, invite_at, created_at").eq("company_id", cid).order("created_at"),
    sb.from("portal_projects").select("portal_id, project_id").eq("company_id", cid),
    sb.from("portal_screens").select("portal_id, screen, mode, fields, pick").eq("company_id", cid),
    sb.from("portal_users").select("portal_id, accepted_at").eq("company_id", cid),
    sb.from("projects").select("id, name, address, hub_ref, cost_plus, status").eq("company_id", cid).not("hub_ref", "is", null).order("name"),
    sb.from("companies").select("contact_phone").eq("id", cid).maybeSingle(),
    // 0042 (client updates) run yet? Until then the Updates screen isn't offered (the database would refuse it).
    sb.rpc("daily_logs_ready"),
    sb.rpc("journal_ready"),   // 0059: the Journal
  ]);
  const rows: PortalRow[] = ((portals ?? []) as { id: string; contact_id: string; invite_at: string | null }[]).map((p) => ({
    id: p.id, contact: p.contact_id, inviteAt: p.invite_at,
    projects: ((pp ?? []) as { portal_id: string; project_id: string }[]).filter((x) => x.portal_id === p.id).map((x) => x.project_id),
    screens: ((screens ?? []) as { portal_id: string; screen: Screen; mode: Mode; fields: string[]; pick: string[] }[])
      .filter((x) => x.portal_id === p.id).map(({ screen, mode, fields, pick }) => ({ screen, mode, fields, pick })),
    signedIn: ((users ?? []) as { portal_id: string }[]).filter((u) => u.portal_id === p.id).length,
  }));
  const projectRows: ProjectRow[] = ((projects ?? []) as { id: string; name: string; address: string | null; hub_ref: string; cost_plus: boolean | null; status: string | null }[])
    .filter((p) => p.status !== "closed").map((p) => ({ id: p.id, name: p.name, address: p.address, ref: p.hub_ref, costPlus: !!p.cost_plus }));
  const contactRows = ((contacts ?? []) as (Omit<ContactRow, "kind"> & { kind: Kind })[]);
  const onlyProject = sp.project && projectRows.some((p) => p.id === sp.project) ? sp.project : null;
  return (
    <PortalsClient
      company={ctx.active.name}
      officePhone={(co as { contact_phone?: string | null } | null)?.contact_phone ?? ""}
      contacts={contactRows}
      portals={rows}
      projects={projectRows}
      onlyProject={onlyProject}
      openPortal={sp.portal && rows.some((r) => r.id === sp.portal) ? sp.portal : null}
      updatesOn={ready.data === true}
      journalOn={journal.data === true}
    />
  );
}
