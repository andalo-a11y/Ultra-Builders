import Link from "next/link";
import type { GuestRole, Project } from "@/lib/types";
import { GUEST_LABEL } from "@/lib/roles";
import { HubLink } from "../../home/HubCard";

// Title bar + tabs shared by every project screen.
export default function ProjectHeader({ project, tab, manager, guestRole }: { project: Project; tab: "items" | "people" | "client" | "notes"; manager: boolean; guestRole: GuestRole | null }) {
  const base = `/projects/${project.id}`;
  return (
    <>
      <div className="top">
        <Link href="/projects" className="btn ghost sm" aria-label="All projects">←</Link>
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{project.name}</h1>
          <div className="faint">{[project.client_name, project.address].filter(Boolean).join(" · ")}</div>
        </div>
        {!guestRole && project.hub_ref && <HubLink projectId={project.hub_ref} className="btn sm">Open in Project Hub</HubLink>}
        {guestRole && <span className="chip">You’re viewing as {GUEST_LABEL[guestRole]}</span>}
      </div>
      {!guestRole && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>Items</Link>
          <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>Schedule notes</Link>
          <Link href={`${base}/people`} aria-current={tab === "people" ? "page" : undefined}>People</Link>
          {manager && <Link href={`${base}/client-view`} aria-current={tab === "client" ? "page" : undefined}>👁 Client &amp; sub views</Link>}
        </div>
      )}
      {(guestRole === "client" || guestRole === "sub") && (
        <div className="tabs" style={{ marginBottom: 16 }}>
          <Link href={base} aria-current={tab === "items" ? "page" : undefined}>Items</Link>
          <Link href={`${base}/notes`} aria-current={tab === "notes" ? "page" : undefined}>Dates &amp; notes for us</Link>
        </div>
      )}
    </>
  );
}
