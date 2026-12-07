// What a client or sub sees of one shared Hub section (and the office's "Preview as them"). Only the fields the
// database sent back exist on each row, so this shows whatever is there and nothing else.
import { fmtDate } from "@/lib/format";
import { STATUS_LABEL, DOC_TYPES, money, type GuestRow, type HubPage } from "@/lib/hub-share";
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
const statusChip = (v: unknown) => s(v) ? <span className={`chip${/done|closed|answered|approved|^paid$/.test(s(v)) ? " ok" : ""}`}>{STATUS_LABEL[s(v)] ?? s(v)}</span> : null;
const CL_TYPE: Record<string, string> = { punch: "Punch item", doc: "Closeout document" };
const IMPACT: Record<string, string> = { yes: "Yes", no: "No", unknown: "Not yet known" };

const files = (v: unknown) => (Array.isArray(v) ? (v as SharedFile[]).filter((f) => f && typeof f.id === "string" && /^[0-9a-f]{32}$/.test(f.id)) : []);

export default function HubSharedList({ page, rows, empty, projectId, canUpload = false, mine = [] }:
  { page: HubPage; rows: GuestRow[]; empty?: string; projectId: string; canUpload?: boolean; mine?: MyUpload[] }) {
  const itemUploads = canUpload && (page === "hub-punch" || page === "hub-rfis");
  if (!rows.length) return <div className="card empty"><h3>{empty ?? "Nothing here yet"}</h3></div>;
  if (page === "hub-budget") {
    const has = (k: string) => rows.some((r) => typeof r[k] === "number");
    return (
      <div className="card shared-money"><table className="t">
        <thead><tr><th>Category</th>{has("budget") && <th className="r">Budget</th>}{has("spent") && <th className="r">Spent</th>}{has("left") && <th className="r">Left</th>}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td>{r.title}</td>{has("budget") && <td className="r">{money(r.budget)}</td>}{has("spent") && <td className="r">{money(r.spent)}</td>}{has("left") && <td className="r">{money(r.left)}</td>}</tr>)}</tbody>
      </table></div>);
  }
  if (page === "hub-estimates") return (
    <div className="card shared-money"><table className="t"><tbody>
      {rows.map((r) => <tr key={r.id} className={r.total ? "total" : ""}><td>{r.title}</td><td className="r">{money(r.amount)}</td></tr>)}
    </tbody></table></div>);
  const sorted = page === "hub-phases" ? [...rows].sort((a, b) => s(a.start).localeCompare(s(b.start))) : rows;
  return (
    <div className="stack" style={{ gap: 10 }}>
      {sorted.map((r) => (
        <article key={r.id} className="card pad stack shared-row" style={{ gap: 6 }}>
          <div className="row" style={{ gap: 8, alignItems: "flex-start" }}><b className="grow">{page === "hub-photos" ? fmtDate(s(r.date)) : r.title || "Untitled"}</b>{page !== "hub-draws" && page !== "hub-invoices" && statusChip(r.status)}</div>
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
          {page === "hub-closeout" && <>
            {(s(r.type) || s(r.due)) && <div className="faint">{[CL_TYPE[s(r.type)] ?? s(r.type), s(r.due) && `Due ${fmtDate(s(r.due))}`].filter(Boolean).join(" · ")}</div>}
            {s(r.notes) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s(r.notes)}</p>}
            {files(r.files).length > 0 && <SharedPhotos files={files(r.files)} projectId={projectId} label={r.title || "Closeout"} />}
          </>}
          {page === "hub-changeorders" && <>
            {s(r.description) && <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{s(r.description)}</p>}
            {(typeof r.amount === "number" || s(r.signedOn)) && <div className="faint">{[typeof r.amount === "number" && <b key="a" className="shared-amt">{money(r.amount)}</b>, s(r.signedOn) && `Signed ${fmtDate(s(r.signedOn))}`].filter(Boolean).map((x, i) => <span key={i}>{i ? " · " : ""}{x}</span>)}</div>}
          </>}
          {page === "hub-draws" && <>
            {(typeof r.amount === "number" || s(r.sentOn)) && <div className="faint">{typeof r.amount === "number" && <b className="shared-amt">{money(r.amount)}</b>}{typeof r.amount === "number" && s(r.sentOn) ? " · " : ""}{s(r.sentOn) && `Sent ${fmtDate(s(r.sentOn))}`}</div>}
            {s(r.paid) && <div>{statusChip(r.paid)}</div>}
            {Array.isArray(r.lines) && r.lines.length > 0 && <table className="t shared-lines"><tbody>{(r.lines as { t: string; amount: number }[]).map((l, i) => <tr key={i}><td>{l.t}</td><td className="r">{money(l.amount)}</td></tr>)}</tbody></table>}
          </>}
          {page === "hub-invoices" && <>
            {(s(r.vendor) || s(r.date) || typeof r.amount === "number") && <div className="faint">{[s(r.vendor), s(r.date) && fmtDate(s(r.date))].filter(Boolean).join(" · ")}{typeof r.amount === "number" && <>{s(r.vendor) || s(r.date) ? " · " : ""}<b className="shared-amt">{money(r.amount)}</b></>}</div>}
            {s(r.paid) && <div className="row" style={{ gap: 8 }}>{statusChip(r.paid)}{s(r.paidOn) && <span className="faint">Paid {fmtDate(s(r.paidOn))}</span>}</div>}
            {files(r.files).length > 0 && <SharedPhotos files={files(r.files)} projectId={projectId} label={r.title || "Invoice"} />}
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
