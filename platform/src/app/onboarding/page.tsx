import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import CreateCompanyForm from "./CreateCompanyForm";
import { getT } from "@/lib/i18n/server";
import { Rich } from "@/lib/i18n/rich";
export async function generateMetadata() { return { title: (await getT())("onb.meta") }; }

export default async function Onboarding({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const ctx = await getCtx();
  const sp = await searchParams;
  if (ctx.companies.length && !sp.new) redirect("/home");
  const t = await getT();
  const domain = process.env.NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN;
  return (
    <div className="auth">
      <div className="card stack">
        <div className="brand" style={{ padding: 0 }}><span className="brand-mark">UB</span> {t("onb.welcome")}</div>
        {!ctx.companies.length && !sp.new && !ctx.guestOf.length ? (
          <>
            <h2>{t("onb.noTeamH")}</h2>
            <p className="muted"><Rich text={t("onb.noTeamP", { email: ctx.email })} /></p>
            <ol className="muted" style={{ margin: "0 0 0 18px", lineHeight: 1.6 }}>
              <li><Rich text={t("onb.step1", { email: ctx.email })} /></li>
              <li>{t("onb.step2")}</li>
              <li>{t("onb.step3")}</li>
            </ol>
            {domain && (
              <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <span className="muted"><Rich text={t("onb.google", { domain })} /></span>
                <form action="/auth/signout" method="post"><button className="btn sm">{t("onb.signOut")}</button></form>
              </div>
            )}
            <p className="faint">{t("onb.newCo")} <a href="/onboarding?new=1" style={{ color: "var(--accent)" }}>{t("onb.setOneUp")}</a>.</p>
          </>
        ) : (
          <>
            <h2>{t("onb.setupH")}</h2>
            <p className="muted">{t("onb.setupP")}</p>
            <CreateCompanyForm />
          </>
        )}
        {ctx.guestOf.length > 0 && !ctx.companies.length && (
          <p className="faint">{t("onb.guest")} <a href="/home" style={{ color: "var(--accent)" }}>{t("onb.goProjects")}</a>. {t("onb.noCompany")}</p>
        )}
      </div>
    </div>
  );
}
