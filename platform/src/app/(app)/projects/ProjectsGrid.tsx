"use client";
// Projects list with saved views (views plan section 2, "Projects" first): filter, sort, group and which details
// show on each card. Personal views save to the person's preferences; company views (0012, page "projects") are
// saved by owner/admin/office. A view changes what you see, never what you may see: the rows come from the
// database already limited to your access.
import Link from "next/link";
import { shortAddress } from "@/lib/short-address";
import { useMemo } from "react";
import ViewBar, { useViews } from "@/components/ViewBar";
import { ProjectCardMenu } from "@/components/DeleteProject";
import { applyView, isHidden, type CompanyViewRow, type Field } from "@/lib/views";
import { fmtDate } from "@/lib/format";
import type { Project } from "@/lib/types";

export interface ProjectRow extends Project { open: number; total: number }
const STATUS = [{ id: "lead", label: "Lead" }, { id: "active", label: "Active" }, { id: "closeout", label: "Closeout" }, { id: "closed", label: "Closed" }];
const pct = (p: ProjectRow) => (p.total ? Math.round(((p.total - p.open) / p.total) * 100) : 0);

export const PROJECT_FIELDS: Field<ProjectRow>[] = [
  { key: "name", label: "Project", kind: "text", locked: true, value: (p) => p.name },
  { key: "status", label: "Status", kind: "choice", choices: STATUS, value: (p) => p.status },
  { key: "client", label: "Client", kind: "text", value: (p) => p.client_name },
  { key: "address", label: "Address", kind: "text", value: (p) => shortAddress(p.address) },
  { key: "progress", label: "Progress", kind: "number", value: (p) => (p.total ? pct(p) : null) },
  { key: "open", label: "Open items", kind: "number", value: (p) => p.open },
  { key: "start", label: "Start", kind: "date", hiddenByDefault: true, value: (p) => p.start_date },
  { key: "end", label: "Finish", kind: "date", hiddenByDefault: true, value: (p) => p.end_date },
  { key: "created", label: "Created", kind: "date", hiddenByDefault: true, value: (p) => p.created_at.slice(0, 10) },
];

export default function ProjectsGrid({ projects, stored, companyId, companyRows, canManage, canDelete }: {
  projects: ProjectRow[]; stored: unknown; companyId: string; companyRows: CompanyViewRow[]; canManage: boolean; canDelete: boolean;
}) {
  const vs = useViews("projects", PROJECT_FIELDS, stored, { companyId, rows: companyRows, canManage });
  const groups = useMemo(() => applyView(projects, PROJECT_FIELDS, vs.view), [projects, vs.view]);
  const on = (k: string) => !isHidden(PROJECT_FIELDS.find((f) => f.key === k)!, vs.view);
  const shown = groups.reduce((n, g) => n + g.rows.length, 0);

  const card = (p: ProjectRow) => {
    const sub = [on("client") && p.client_name, on("address") && shortAddress(p.address)].filter(Boolean).join(" · ");
    const dates = [on("start") && p.start_date && `Start ${fmtDate(p.start_date)}`, on("end") && p.end_date && `Finish ${fmtDate(p.end_date)}`,
      on("created") && `Created ${fmtDate(p.created_at.slice(0, 10))}`].filter(Boolean).join(" · ");
    return (
      <div key={p.id} style={{ position: "relative" }}>
        <Link href={`/projects/${p.id}`} className="card pcard">
          <div className="row" style={{ paddingRight: 36 }}><h3 className="grow">{p.name}</h3>{on("status") && <span className="chip">{STATUS.find((s) => s.id === p.status)?.label}</span>}</div>
          {(on("client") || on("address")) && <div className="faint">{sub || "No client or address yet"}</div>}
          {on("progress") && <div className="meter" aria-label={`${pct(p)}% done`}><i style={{ width: `${pct(p)}%` }} /></div>}
          {on("open") && <div className="faint">{p.open} open · {p.total - p.open} done</div>}
          {dates && <div className="faint">{dates}</div>}
        </Link>
        <ProjectCardMenu id={p.id} name={p.name} canDelete={canDelete} />
      </div>
    );
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      <ViewBar fields={PROJECT_FIELDS} {...vs} />
      {groups.map((g) => g.label
        ? <section key={g.key} className="stack" style={{ gap: 10 }}>
            <div className="section-title"><h2>{g.label}</h2><span className="chip">{g.rows.length}</span></div>
            <div className="grid-cards">{g.rows.map(card)}</div>
          </section>
        : <div key="all" className="grid-cards">{g.rows.map(card)}</div>)}
      {!shown && projects.length > 0 && <div className="card empty"><h3>No projects match this view</h3><p>Change the filter above, or pick another view.</p></div>}
    </div>
  );
}
