import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { nameOf } from "@/lib/data";
import { isAdmin, ROLE_HELP, ROLE_LABEL } from "@/lib/roles";
import type { CompanyRole } from "@/lib/types";
import { CompanyBackground, LogoPicker } from "@/components/LookSettings";
import { CompanyName, DomainAccess, HubSyncKey, InviteStaff, MemberRow, PendingInvite } from "./TeamClient";
export const metadata = { title: "Team" };

export default async function Team() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/home");
  const co = ctx.active;
  const admin = isAdmin(co.role);
  const sb = await supabaseServer();
  const [{ data: members }, { data: invites }, { data: hubKeySince }, { data: domainRows }] = await Promise.all([
    sb.from("company_members").select("user_id, role, title, money").eq("company_id", co.id),
    admin ? sb.from("invitations").select("id, email, role, expires_at").eq("company_id", co.id).is("project_id", null).is("accepted_at", null) : Promise.resolve({ data: [] }),
    admin ? sb.rpc("hub_has_sync_key", { p_company: co.id }) : Promise.resolve({ data: null }),
    admin ? sb.rpc("get_company_domain", { p_company: co.id }) : Promise.resolve({ data: [] }),
  ]);
  const domainNow = ((domainRows ?? []) as { domain: string; role: CompanyRole }[])[0] ?? null;
  const ids = (members ?? []).map((m) => m.user_id);
  const { data: profiles } = ids.length ? await sb.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const prof = new Map((profiles ?? []).map((p) => [p.id, p]));
  const rows = (members ?? []).map((m) => ({ id: m.user_id, role: m.role as CompanyRole, money: !!m.money, name: nameOf(prof.get(m.user_id)), email: prof.get(m.user_id)?.email ?? null }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>{admin ? "Team" : "Company"}</h1></div>
      <div className="page stack" style={{ gap: 22, maxWidth: 900 }}>
        <CompanyName id={co.id} name={co.name} canEdit={admin} />

        <section id="look">
          <div className="section-title"><h2>Look</h2></div>
          <div className="card pad stack" style={{ gap: 22 }}>
            <LogoPicker companyId={co.id} name={co.name} branding={co.branding ?? {}} canEdit={admin} />
            <CompanyBackground companyId={co.id} branding={co.branding ?? {}} canEdit={admin} />
            {!admin && <p className="faint" style={{ margin: 0 }}>Only owners and admins can change these.</p>}
          </div>
        </section>

        <section>
          <div className="section-title"><h2>People</h2><span className="chip">{rows.length}</span></div>
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>Name</th><th>Role</th><th title="Can see and change bills, invoices, draws, budget and job cost">Money</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => <MemberRow key={r.id} member={r} me={ctx.userId} canEdit={admin} viewerIsOwner={co.role === "owner"} />)}
                {(invites ?? []).map((i) => <PendingInvite key={i.id} invite={i as { id: string; email: string; role: CompanyRole; expires_at: string }} />)}
              </tbody>
            </table>
          </div>
        </section>

        {admin && <InviteStaff />}

        {admin && (
          <section>
            <div className="section-title"><h2>Automatic access</h2></div>
            <DomainAccess companyId={co.id} current={domainNow} suggested={process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN ?? ""} isOwner={co.role === "owner"} />
          </section>
        )}

        {admin && (
          <section>
            <div className="section-title"><h2>Project Hub nightly copy</h2></div>
            <HubSyncKey companyId={co.id} since={(hubKeySince as string | null) ?? null} />
          </section>
        )}

        <section>
          <div className="section-title"><h2>What each role can do</h2></div>
          <div className="card">
            <table className="t"><tbody>
              {(Object.keys(ROLE_LABEL) as CompanyRole[]).map((r) => <tr key={r}><td style={{ fontWeight: 700, width: 140 }}>{ROLE_LABEL[r]}</td><td className="muted">{ROLE_HELP[r]}</td></tr>)}
            </tbody></table>
          </div>
        </section>

        {admin && (
          <section>
            <div className="section-title"><h2>Your data</h2></div>
            <div className="card pad stack">
              <p className="muted">Your company’s records belong to you. Download everything — projects, items, comments, costs, file list and the full change history — as one file, any time.</p>
              <div><a className="btn" href="/api/export" download>Download all company data (JSON)</a></div>
              <p className="faint">Every change is recorded in a history that nobody, including admins, can edit or delete.</p>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
