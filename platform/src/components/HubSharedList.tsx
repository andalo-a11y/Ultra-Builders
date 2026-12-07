// What a client or sub sees of one shared Hub section (and the office's "Preview as them"). Only the fields the
// database sent back exist on each row, so this shows whatever is there and nothing else.
import { fmtDate } from "@/lib/format";
import { STATUS_LABEL, DOC_TYPES, type GuestRow, type HubPage } from "@/lib/hub-share";
import SharedPhotos, { type SharedFile } from "./SharedPhotos";
import GuestUpload from "./GuestUpload";

// What this client or sub sent themselves (0020): seen by them and our office until the office adds it to an item.
export type MyUpload = { item: string | null; note?: string; at?: string; file: { id: string; name?: string; type?: string } };
export function MyUploads({ list, projectId, label }: { list: MyUpload[]; projectId: string; label: string }) {
  const f = list.map((u) => u.file).filter((x) => x && /^[0-9a-f]{32}$/.test(x.id));
  if (!f.length) return null;
  return (
    <div className="guest-mine stack" style={{ gap: 6 }}>
      <div className="faint">{label} <span style={{ fontSize: 12 }}>· only you and our office see these</span></div>
      <SharedPhotos files={f} projectId={projectId} label={label} />
    </div>
  );
}

const s = (v: unknown) => (typeof v === "string" ? v : "");
const statusChip = (v: unknown) => s(v) ? <span className={`chip${/done|closed|answered/.test(s(v)) ? " ok" : ""}`}>{STATUS_LABEL[s(v)] ?? s(v)}</span> : null;
const IMPACT: Record<string, string> = { yes: "Yes", no: "No", unknown: "Not yet known" };

const files = (v: unknown) => (Array.isArray(v) ? (v as SharedFile[]).filter((f) => f && typeof f.id === "string" && /^[0-9a-f]{32}$/.test(f.id)) : []);

export default function HubSharedList({ page, rows, empty, projectId, canUpload = false, mine = [] }:
  { page: HubPage; rows: GuestRow[]; empty?: string; projectId: string; canUpload?: boolean; mine?: MyUpload[] }) {
  const itemUploads = canUpload && (page === "hub-punch" || page === "hub-rfis");
  if (!rows.length) return <div className="card empty"><h3>{empty ?? "Nothing here yet"}</h3></div>;
  const sorted = page === "hub-phases" ? [...rows].sort((a, b) => s(a.start).localeCompare(s(b.start))) : rows;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {sorted.map((r) => (
        <article key={r.id} className="card pad stack shared-row" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><b className="grow">{page === "hub-photos" ? fmtDate(s(r.date)) : r.title || "Untitled"}</b>{statusChip(r.status)}</div>
          {page === "hub-punch" && <>
            {(s(r.location) || s(r.due) || s(r.priority)) && <div className="faint">{[s(r.location), s(r.due) && `Due ${fmtDate(s(r.due))}${s(r.endDate) ? ` – ${fmtDate(s(r.endDate))}` : ""}`, s(r.priority) && `${s(r.priority)} priority`].filter(Boolean).join(" · ")}</div>}
            {s(r.description) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s(r.description)}</p>}
            {Array.isArray(r.checklist) && r.checklist.length > 0 && <ul className="shared-check">{(r.checklist as { t: string; done: boolean }[]).map((c, i) => <li key={i} className={c.done ? "done" : ""}>{c.done ? "✓ " : "○ "}{c.t}</li>)}</ul>}
            {files(r.files).length > 0 && <SharedPhotos files={files(r.files)} projectId={projectId} label={r.title || "Photo"} />}
          </>}
          {page === "hub-photos" && <>
            {s(r.building) && <div className="faint">{s(r.building)}</div>}
            {files(r.files).length > 0 ? <SharedPhotos files={files(r.files)} projectId={projectId} label={`Site photos ${fmtDate(s(r.date))}`} /> : <div className="faint">No photos on our site for this day.</div>}
          </>}
          {page === "hub-documents" && <>
            <div className="faint">{[DOC_TYPES.find((t) => t.id === s(r.type))?.label, s(r.discipline), s(r.rev) && `Rev ${s(r.rev)}`, s(r.date) && fmtDate(s(r.date)), s(r.from) && `From ${s(r.from)}`].filter(Boolean).join(" · ")}</div>
            {s(r.notes) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s(r.notes)}</p>}
            {files(r.files).length > 0 && <SharedPhotos files={files(r.files)} projectId={projectId} label={r.title || "Document"} />}
          </>}
          {page === "hub-phases" && <>
            {(s(r.start) || s(r.finish)) && <div className="faint">{[s(r.start) && fmtDate(s(r.start)), s(r.finish) && fmtDate(s(r.finish))].filter(Boolean).join(" – ")}</div>}
            {typeof r.progress === "number" && <div className="meter" aria-label={`${r.progress}% done`}><i style={{ width: `${Math.max(0, Math.min(100, r.progress))}%` }} /></div>}
            {s(r.notes) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s(r.notes)}</p>}
          </>}
          {page === "hub-rfis" && <>
            {s(r.reference) && <div className="faint">Reference: {s(r.reference)}</div>}
            {s(r.question) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Question:</b> {s(r.question)}</p>}
            {(s(r.sentOn) || s(r.needBy) || s(r.answeredOn)) && <div className="faint">{[s(r.sentOn) && `Sent ${fmtDate(s(r.sentOn))}`, s(r.needBy) && `Answer needed by ${fmtDate(s(r.needBy))}`, s(r.answeredOn) && `Answered ${fmtDate(s(r.answeredOn))}`].filter(Boolean).join(" · ")}</div>}
            {s(r.answer) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}><b>Answer:</b> {s(r.answer)}</p>}
            {(s(r.costImpact) || s(r.timeImpact)) && <div className="faint">Changes cost: {IMPACT[s(r.costImpact)] ?? "—"} · Changes schedule: {IMPACT[s(r.timeImpact)] ?? "—"}</div>}
            {files(r.files).length > 0 && <SharedPhotos files={files(r.files)} projectId={projectId} label={r.title || "RFI"} />}
          </>}
          {itemUploads && <>
            <MyUploads list={mine.filter((m) => m.item === r.id)} projectId={projectId} label="Your photos & files" />
            <GuestUpload projectId={projectId} page={page as "hub-punch" | "hub-rfis"} item={r.id} compact />
          </>}
        </article>
      ))}
    </div>
  );
}
