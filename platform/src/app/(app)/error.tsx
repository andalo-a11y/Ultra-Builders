"use client";
import { useT } from "@/components/I18n";
// A friendly screen if a page fails to load, with a way to retry.
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <div className="h-panel" style={{ textAlign: "center", padding: "44px 20px" }}>
      <h2 style={{ marginBottom: 6 }}>{t("err.title")}</h2>
      <p className="muted">{t("err.body")}</p>
      <p style={{ marginTop: 18, display: "flex", gap: 10, justifyContent: "center" }}>
        <button type="button" className="btn primary" onClick={reset}>{t("err.retry")}</button>
        <a className="btn" href="/home">{t("err.home")}</a>
      </p>
    </div>
  );
}
