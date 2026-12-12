import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { nameOf } from "@/lib/data";
import { isAdmin, roleHelpL, roleL, ROLE_LABEL } from "@/lib/roles";
import { getT } from "@/lib/i18n/server";
import type { CompanyRole } from "@/lib/types";
import { ChooseBackgroundPrompt, CompanyBackground, LogoPicker } from "@/components/LookSettings";
import { CompanyName, DomainAccess, HubSyncKey, InviteStaff, MemberRow, PendingInvite } from "./TeamClient";
export async function generateMetadata() { return { title: (await getT())("off.tm.team") }; }

export default async function Team() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/home");
  const co = ctx.active;
  const admin = isAdmin(co.role);
  const sb = await supabaseServer();
  const t = await getT();
  // the invited name (0040); before that column exists, read the invites without it
  const staffInvites = async () => {
    const q = (cols: string) => sb.from("invitations").select(cols).eq("company_id", co.id).is("project_id", null).is("accepted_at", null);
    const r = await q("id, email, role, expires_at, full_name");
    return r.error?.code === "42703" ? await q("id, email, role, expires_at") : r;
  };
  const [{ data: members }, { data: invites }, { data: hubKeySince }, { data: domainRows }] = await Promise.all([
    sb.from("company_members").select("user_id, role, title, money").eq("company_id", co.id),
    admin ? staffInvites() : Promise.resolve({ data: [] }),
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
      <div className="top"><h1 style={{ fontSize: 18 }}>{admin ? t("off.tm.team") : t("off.tm.company")}</h1></div>
      {/* a new company is asked to choose its background (on the old Home page until the one menu, owner 2026-12-11) */}
      {admin && co.branding?.chosen !== true && <ChooseBackgroundPrompt companyId={co.id} />}
      <div className="page stack" style={{ gap: 22, maxWidth: 900 }}>
        <CompanyName id={co.id} name={co.name} canEdit={admin} />

        <section id="look" className="sbox">
          <div className="section-title"><h2>{t("off.tm.look")}</h2></div>
          <div className="card pad stack" style={{ gap: 22 }}>
            <LogoPicker companyId={co.id} name={co.name} branding={co.branding ?? {}} canEdit={admin} />
            <CompanyBackground companyId={co.id} branding={co.branding ?? {}} canEdit={admin} />
            {!admin && <p className="faint" style={{ margin: 0 }}>{t("off.tm.onlyAdmins")}</p>}
          </div>
        </section>

        <section className="sbox">
          <div className="section-title"><h2>{t("off.tm.people")}</h2><span className="chip">{rows.length}</span></div>
          <div className="card" style={{ overflowX: "auto" }}>
            <table className="t">
              <thead><tr><th>{t("off.tm.name")}</th><th>{t("off.tm.role")}</th><th title={t("off.tm.moneyTip")}>{t("off.tm.money")}</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => <MemberRow key={r.id} member={r} me={ctx.userId} canEdit={admin} viewerIsOwner={co.role === "owner"} />)}
                {((invites ?? []) as unknown as { id: string; email: string; role: CompanyRole; expires_at: string; full_name?: string | null }[]).map((i) => <PendingInvite key={i.id} invite={i} />)}
              </tbody>
            </table>
          </div>
        </section>

        {admin && <InviteStaff />}

        {admin && (
          <section className="sbox">
            <div className="section-title"><h2>{t("off.tm.auto")}</h2></div>
            <DomainAccess companyId={co.id} current={domainNow} suggested={process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN ?? ""} isOwner={co.role === "owner"} />
          </section>
        )}

        {admin && (
          <section className="sbox">
            <div className="section-title"><h2>{t("off.tm.nightly")}</h2></div>
            <HubSyncKey companyId={co.id} since={(hubKeySince as string | null) ?? null} />
          </section>
        )}

        <section className="sbox">
          <div className="section-title"><h2>{t("off.tm.roles")}</h2></div>
          <div className="card">
            <table className="t"><tbody>
              {(Object.keys(ROLE_LABEL) as CompanyRole[]).map((r) => <tr key={r}><td style={{ fontWeight: 700, width: 140 }}>{roleL(t, r)}</td><td className="muted">{roleHelpL(t, r)}</td></tr>)}
            </tbody></table>
          </div>
        </section>

        {admin && (
          <section className="sbox">
            <div className="section-title"><h2>{t("off.tm.data")}</h2></div>
            <div className="card pad stack">
              <p className="muted">{t("off.tm.dataP")}</p>
              <div><a className="btn" href="/api/export" download>{t("off.tm.download")}</a></div>
              <p className="faint">{t("off.tm.history")}</p>
              <div><a href="/settings/speed">{t("off.sp.link")}</a></div>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
