import { getT } from "@/lib/i18n/server";
export async function generateMetadata() { return { title: (await getT())("nf.meta") }; }
// Shown for a link that doesn't exist (or a project you don't have access to).
export default async function NotFound() {
  const t = await getT();
  return (
    <div className="auth">
      <div className="h-panel" style={{ textAlign: "center", padding: "40px 24px", maxWidth: 460 }}>
        <h2 style={{ marginBottom: 6 }}>{t("nf.title")}</h2>
        <p className="muted">{t("nf.body")}</p>
        <p style={{ marginTop: 18 }}><a className="btn primary" href="/home">{t("nf.home")}</a></p>
      </div>
    </div>
  );
}
