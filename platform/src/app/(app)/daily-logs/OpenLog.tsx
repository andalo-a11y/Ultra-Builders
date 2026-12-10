"use client";
import type { ReactNode } from "react";

// One row of the all-jobs list: opens that job's Daily Log tab in the Project Hub on that day (the Hub reads the
// project from "ubp-project" and the day from sessionStorage "ub-dl-date", src/hub/dailylog.ts).
export default function OpenLog({ project, date, children }: { project: string; date: string; children: ReactNode }) {
  return (
    <button type="button" className="dlx-row" onClick={() => {
      try { localStorage.setItem("ubp-project", project); sessionStorage.setItem("ub-dl-date", date); } catch { /* storage off: the Hub opens today */ }
      location.href = "/hub#dailylog";
    }}>
      {children}
    </button>
  );
}
