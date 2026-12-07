import Link from "next/link";
import { getCtx } from "@/lib/context";
import { GUEST_LABEL, ROLE_LABEL } from "@/lib/roles";
import PrefsForm from "./PrefsForm";
import PasswordForm from "./PasswordForm";
import { MyBackground } from "@/components/LookSettings";
import { lockedFor, menuItems } from "@/lib/menu";
import { LangSwitch } from "@/components/I18n";
export const metadata = { title: "My settings" };

export default async function Me() {
  const ctx = await getCtx();
  const locked = lockedFor(ctx.active?.role);
  return (
    <>
      <div className="top"><h1 style={{ fontSize: 18 }}>My settings</h1></div>
      <div className="page stack" style={{ gap: 22, maxWidth: 760 }}>
        <section id="language">
          {/* first on the page: the "Choose your language" screen sends people here (owner request 2026-12-07) */}
          <div className="section-title"><h2>Language / Idioma</h2></div>
          <div className="card pad row" style={{ gap: 16, justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
            <p className="faint" style={{ margin: 0 }}>The whole app, on every device you use. · Toda la aplicación, en todos tus dispositivos.</p>
            <LangSwitch />
          </div>
        </section>
        <PrefsForm name={ctx.name} email={ctx.email} prefs={ctx.prefs}
          menu={menuItems(ctx).map(({ href, label }) => ({ href, label, locked: locked.includes(href) }))} />
        {(ctx.active || ctx.guestOf[0]) && (
          <section id="background">
            <div className="section-title"><h2>Background</h2></div>
            <div className="card pad stack" style={{ gap: 10 }}>
              <p className="faint" style={{ margin: 0 }}>Only you see this, on every page of the website and the Project Hub.</p>
              <MyBackground current={ctx.prefs.background}
                branding={ctx.active?.branding ?? ctx.guestOf[0]?.company_branding ?? {}} companyName={ctx.active?.name ?? ctx.guestOf[0]?.company_name ?? "Company"} />
            </div>
          </section>
        )}
        <PasswordForm />
        <section>
          <div className="section-title"><h2>Your access</h2></div>
          <div className="card">
            <table className="t"><tbody>
              {ctx.companies.map((c) => <tr key={c.id}><td style={{ fontWeight: 600 }}>{c.name}</td><td className="muted">{ROLE_LABEL[c.role]}</td>
                <td style={{ textAlign: "right" }}>{(c.role === "owner" || c.role === "admin") && c.id === ctx.active?.id && <Link className="btn sm" href="/settings/company">Rename company</Link>}</td></tr>)}
              {ctx.guestOf.map((g) => <tr key={g.project_id}><td style={{ fontWeight: 600 }}>{g.project_name}</td><td className="muted">{GUEST_LABEL[g.role]} · invited by {g.company_name}</td><td /></tr>)}
            </tbody></table>
          </div>
          <p className="faint" style={{ marginTop: 8 }}>Your name and email are visible only to people you share a company or project with.</p>
        </section>
        <form action="/auth/signout" method="post" style={{ alignSelf: "flex-start" }}><button className="btn sm on-photo">Sign out</button></form>
      </div>
    </>
  );
}
