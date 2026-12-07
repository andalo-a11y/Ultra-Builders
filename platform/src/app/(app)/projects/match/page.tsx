import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/roles";
import type { Project } from "@/lib/types";
import MatchRow from "./MatchRow";
export const metadata = { title: "Match projects" };

// One project list (owner OK 2026-12-07): owners and admins match each website project to its Hub project. We guess
// from the name and address; nothing is matched until the owner presses Match, and nothing is ever deleted.
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 1 || /\d/.test(w)));
const num = (t: string) => t.match(/\b\d+[a-z]?\b/i)?.[0]?.toLowerCase() ?? null;
function score(a: string, b: string) {
  const na = num(a), nb = num(b);
  if (na && nb && na !== nb) return 0;            // different street numbers or lots: not the same job
  const A = words(a), B = words(b);
  let both = 0; for (const w of A) if (B.has(w)) both++;
  return both / Math.max(1, Math.min(A.size, B.size));
}

export default async function Match() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/projects");
  if (!isAdmin(ctx.active.role)) redirect("/projects");
  const sb = await supabaseServer();
  const [{ data: rows }, { data: docs }] = await Promise.all([
    sb.from("projects").select("*").eq("company_id", ctx.active.id).order("name"),
    sb.rpc("hub_read", { p_company: ctx.active.id, p_parent: "projects" }),
  ]);
  const projects = (rows ?? []) as Project[];
  const hub = ((docs ?? []) as { doc_id: string; data: Record<string, unknown> }[])
    .map((d) => ({ id: d.doc_id, name: String(d.data.name ?? "") || d.doc_id, address: String(d.data.address ?? "") }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const taken = new Map(projects.filter((p) => p.hub_ref).map((p) => [p.hub_ref!, p.id]));
  const guess = (p: Project) => {
    const text = [p.name, p.address].filter(Boolean).join(" ");
    let best: string | null = null, top = 0;
    for (const h of hub) {
      if (taken.has(h.id)) continue;
      const s = Math.max(score(text, h.name), score(text, [h.name, h.address].join(" ")));
      if (s > top) { top = s; best = h.id; }
    }
    return top >= 0.5 ? best : null;
  };
  const open = projects.filter((p) => !p.hub_ref), done = projects.filter((p) => p.hub_ref);
  return (
    <>
      <div className="top"><Link href="/projects" className="btn ghost sm" aria-label="All projects">←</Link><h1 style={{ fontSize: 18 }}>Match to Hub projects</h1></div>
      <div className="page stack" style={{ gap: 18 }}>
        <p className="faint" style={{ margin: 0 }}>Each website project (its items, client &amp; sub sharing and schedule notes) becomes the website side of one Project Hub project. We’ve guessed from the names; check each one and press Match. Projects you don’t match stay listed under Projects. Nothing is deleted.</p>
        {!hub.length && <div className="card empty"><h3>No Hub projects yet</h3><p>Add projects in the <a href="/hub" style={{ textDecoration: "underline" }}>Project Hub</a> first.</p></div>}
        {hub.length > 0 && open.length > 0 && <section className="stack" style={{ gap: 10 }}>
          <div className="section-title"><h2>Not matched yet</h2><span className="chip">{open.length}</span></div>
          {open.map((p) => <MatchRow key={p.id} id={p.id} name={p.name} sub={[p.client_name, p.address].filter(Boolean).join(" · ")} linked={null} guess={guess(p)}
            hub={hub.map((h) => ({ ...h, taken: taken.has(h.id) }))} />)}
        </section>}
        {done.length > 0 && <section className="stack" style={{ gap: 10 }}>
          <div className="section-title"><h2>Matched</h2><span className="chip">{done.length}</span></div>
          {done.map((p) => <MatchRow key={p.id} id={p.id} name={p.name} sub={[p.client_name, p.address].filter(Boolean).join(" · ")}
            linked={hub.find((h) => h.id === p.hub_ref)?.name ?? p.hub_ref!} guess={null} hub={[]} />)}
        </section>}
        {!open.length && !done.length && <div className="card empty"><h3>Nothing to match</h3><p>All your projects are in the Project Hub.</p></div>}
      </div>
    </>
  );
}
