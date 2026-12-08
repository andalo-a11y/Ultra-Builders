// A note or description on the website pages, laid out like the Project Hub's (owner 2026-12-09): "Label: value"
// lines one per line with the label bold; "Facts / Assumptions / Opinion" as short labelled sections; "Source:"
// links as chips. Plain text that has none of that shows as it is (pre-wrap). React escapes everything; a chip is
// made only for an https link or the site's own /_blob/<id> file.
import { parseNote, type NoteItem } from "@/lib/notefmt";

const SEC: Record<string, string> = { facts: "Facts", assumptions: "Assumptions", opinion: "Opinion" };
const safeHref = (u: string) => (/^https:\/\/[^\s"'<>]+$/.test(u) || /^\/_blob\/[0-9a-f]{32}$/.test(u) ? u : null);
const chipLabel = (u: string) => {
  if (u.startsWith("/_blob/")) return "File";
  try {
    const h = new URL(u).hostname;
    return h === "mail.google.com" ? "Email" : /(^|\.)qbo\.intuit\.com$/.test(h) ? "QuickBooks" : /(^|\.)dropbox\.com$/.test(h) ? "Dropbox" : h.replace(/^www\./, "");
  } catch { return "Link"; }
};
const Item = ({ it }: { it: NoteItem }) => (
  <li>
    {it.label && <b>{it.label}:</b>}{it.label && it.text ? " " : ""}{it.text}
    {it.parts.length > 0 && <ul className="note-sub">{it.parts.map((p, i) => <li key={i}>{p}</li>)}</ul>}
  </li>
);

export default function NoteText({ text, className = "", max }: { text: unknown; className?: string; max?: number }) {
  const raw = typeof text === "string" ? (max ? text.slice(0, max) : text) : "";
  if (!raw.trim()) return null;
  const p = parseNote(raw, null, false);
  if (!p.rich) return <div className={className} style={{ whiteSpace: "pre-wrap" }}>{raw}</div>;
  const links = p.sources.map((u) => [u, safeHref(u)] as const);
  return (
    <div className={`note-text ${className}`}>
      {p.sections.map((s) => (
        <div key={s.key} className={`note-sec note-${s.key}`}>
          {SEC[s.key] && <div className="note-h">{SEC[s.key]}</div>}
          <ul className="note-lines">{s.items.map((it, i) => <Item key={i} it={it} />)}</ul>
        </div>
      ))}
      {links.length > 0 && <div className="note-srcs">{links.map(([u, h], i) => h
        ? <a key={i} className="chip" href={h} target="_blank" rel="noopener noreferrer">{chipLabel(u)} ↗</a>
        : <span key={i} className="faint">{u}</span>)}</div>}
    </div>
  );
}
