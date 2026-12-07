import Link from "next/link";
import type { Item } from "@/lib/types";
import { statusesFor, KIND_LABEL, PRIORITY } from "@/lib/roles";
import { isClosed, isOverdue } from "@/lib/format";
import { fmtDate, labelOf, type Lang } from "@/lib/i18n";

// One line per item, used on My Work. Clicking opens the item on its project.
export default function ItemRow({ item, projectName, lang = "en" }: { item: Item; projectName?: string; lang?: Lang }) {
  const st = statusesFor(item.kind).find((s) => s.id === item.status);
  const stLabel = st ? labelOf(lang, "status." + st.id, st.label) : undefined;
  return (
    <Link href={`/projects/${item.project_id}?item=${item.id}`} className={`lrow ${isClosed(item) ? "done" : ""}`}>
      <span className="dot" style={{ background: st?.color }} title={stLabel} />
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{item.title}</div>
        <div className="faint">
          {[projectName, item.location, item.kind !== "punch" ? labelOf(lang, "kind." + item.kind, KIND_LABEL[item.kind]) : null].filter(Boolean).join(" · ")}
        </div>
      </div>
      {item.priority && <span className="chip"><span className="dot" style={{ background: PRIORITY[item.priority].color }} />{labelOf(lang, "pri." + item.priority, PRIORITY[item.priority].label)}</span>}
      {item.due_date && <span className={`faint ${isOverdue(item) ? "overdue" : ""}`}>{fmtDate(lang, item.due_date, { month: "short", day: "numeric" })}</span>}
    </Link>
  );
}
