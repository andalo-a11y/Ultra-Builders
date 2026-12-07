// Shown instantly while a page loads, in the same shape as the dashboard.
import { getT } from "@/lib/i18n/server";
export default async function Loading() {
  const t = await getT();
  return (
    <div aria-busy="true" aria-label={t("nav.loading")}>
      <div className="sk" style={{ height: 84, marginBottom: 16 }} />
      <div className="h-kpis">{[0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 92, borderRadius: 22 }} />)}</div>
      <div className="h-grid2"><div className="sk" style={{ height: 320 }} /><div className="sk" style={{ height: 320 }} /></div>
    </div>
  );
}
