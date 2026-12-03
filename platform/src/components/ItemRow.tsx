import Link from "next/link";
import type { Item } from "@/lib/types";
import { statusesFor, KIND_LABEL, PRIORITY } from "@/lib/roles";
import { fmtDate, isClosed, isOverdue } from "@/lib/format";

// One line per item, used on My Work. Clicking opens the item on its project.
export default function ItemRow({ item, projectName }: { item: Item; projectName?: string }) {
  const st = statusesFor(item.kind).find((s) => s.id === item.status);
  return (
    <Link href={`/projects/${item.project_id}?item=${item.id}`} className={`lrow ${isClosed(item) ? "done" : ""}`}>
      <span className="dot" style={{ background: st?.color }} title={st?.label} />
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{item.title}</div>
        <div className="faint">
          {[projectName, item.location, item.kind !== "punch" ? KIND_LABEL[item.kind] : null].filter(Boolean).join(" · ")}
        </div>
      </div>
      {item.priority && <span className="chip"><span className="dot" style={{ background: PRIORITY[item.priority].color }} />{PRIORITY[item.priority].label}</span>}
      {item.due_date && <span className={`faint ${isOverdue(item) ? "overdue" : ""}`}>{fmtDate(item.due_date)}</span>}
    </Link>
  );
}
