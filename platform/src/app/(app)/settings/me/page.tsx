import Link from "next/link";
import { getCtx } from "@/lib/context";
import { guestL, roleL } from "@/lib/roles";
import { getT } from "@/lib/i18n/server";
import PrefsForm from "./PrefsForm";
import PasswordForm from "./PasswordForm";
import { MyBackground } from "@/components/LookSettings";
import { lockedFor, menuItems, menuPerson, staffMenuPages } from "@/lib/menu";
import { BUILT_SLOTS, mapSavedMenu } from "@/lib/menu-def";
import { supabaseServer } from "@/lib/supabase/server";
import { LangSwitch } from "@/components/I18n";
export async function generateMetadata() { return { title: (await getT())("off.me.title") }; }

export default async function Me() {
  const ctx = await getCtx();
  const locked = lockedFor(ctx.active?.role);
  const t = await getT();
  // Menu: staff hide / reorder the one menu (its Hub tabs, pages and Tools; old saved addresses mapped, nothing lost);
  // guests their own short website menu. Field crew: the money switch decides whether the Money entries are listed.
  const money = ctx.active?.role === "field" ? (await (await supabaseServer()).rpc("my_money", { p_company: ctx.active.id })).data === true : true;
  const menu = ctx.active ? staffMenuPages({ ...menuPerson(ctx, money), slots: BUILT_SLOTS }, t.lang)
    : menuItems(ctx, t.lang).map(({ href, label }) => ({ href, label, locked: locked.includes(href) }));
  const prefs = ctx.active ? { ...ctx.prefs, ...(ctx.prefs.menu ? { menu: mapSavedMenu(ctx.prefs.menu) } : {}) } : ctx.prefs;
  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>{t("off.me.title")}</h1></div>
      <div className="page stack" style={{ gap: 22, maxWidth: 760 }}>
        <section id="language" className="sbox">
          {/* first on the page: the "Choose your language" screen sends people here (owner request 2026-12-07) */}
          <div className="section-title"><h2>Language / Idioma</h2></div>
          <div className="card pad row" style={{ gap: 16, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
            <p className="faint" style={{ margin: 0 }}>The whole app, on every device you use. · Toda la aplicación, en todos tus dispositivos.</p>
            <LangSwitch />
          </div>
        </section>
        <PrefsForm name={ctx.name} email={ctx.email} prefs={prefs} menu={menu} />
        {(ctx.active || ctx.guestOf[0]) && (
          <section id="background" className="sbox">
            <div className="section-title"><h2>{t("off.me.bg")}</h2></div>
            <div className="card pad stack" style={{ gap: 10 }}>
              <p className="faint" style={{ margin: 0 }}>{t("off.me.bgP")}</p>
              <MyBackground current={ctx.prefs.background}
                branding={ctx.active?.branding ?? ctx.guestOf[0]?.company_branding ?? {}} companyName={ctx.active?.name ?? ctx.guestOf[0]?.company_name ?? t("off.tm.company")} />
            </div>
          </section>
        )}
        <PasswordForm />
        <section className="sbox">
          <div className="section-title"><h2>{t("off.me.access")}</h2></div>
          <div className="card">
            <table className="t"><tbody>
              {ctx.companies.map((c) => <tr key={c.id}><td style={{ fontWeight: 600 }}>{c.name}</td><td className="muted">{roleL(t, c.role)}</td>
                <td style={{ textAlign: "right" }}>{(c.role === "owner" || c.role === "admin") && c.id === ctx.active?.id && <Link className="btn sm" style={{ whiteSpace: "normal", textAlign: "center" }} href="/settings/company">{t("off.me.rename")}</Link>}</td></tr>)}
              {ctx.guestOf.map((g) => <tr key={g.project_id}><td style={{ fontWeight: 600 }}>{g.project_name}</td><td className="muted">{guestL(t, g.role)} · {t("off.me.invitedBy", { company: g.company_name })}</td><td /></tr>)}
            </tbody></table>
          </div>
          <p className="faint" style={{ marginTop: 8 }}>{t("off.me.privacy")}</p>
        </section>
        <form action="/auth/signout" method="post" style={{ alignSelf: "flex-start" }}><button className="btn sm on-photo">{t("off.me.signOut")}</button></form>
      </div>
    </>
  );
}
