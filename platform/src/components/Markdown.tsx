// Assistant answers, drawn the way a chat app draws them (owner 2026-12-09: "it looks almost like code… make it
// as easy to read as your chat"). The assistant writes Markdown (headings, **bold**, lists, tables); this turns it
// into real headings, lists and tables.
// Safety: it builds React elements only (never raw HTML, no dangerouslySetInnerHTML), so text from the model, a bill
// or an email can't inject markup or script. Links open only for http(s) addresses and this website's own paths.
// Works while the answer is still streaming in: a half-written table or ** simply shows as text until it's complete.
import { Fragment, type ReactNode } from "react";

const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const BULLET = /^(\s*)([-*+•])\s+(.*)$/;
const ORDERED = /^(\s*)(\d{1,4})[.)]\s+(.*)$/;
const HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const NUMERIC = /^[-+−(]?\s*[$€£]?\s*[-+−]?[\d,]*\.?\d+\s*%?\)?$|^[—–-]$/;

/** A link is shown as a link only for web addresses and this site's own pages; anything else stays plain text. */
export function safeHref(raw: string): string | null {
  const u = raw.trim();
  if (/^https?:\/\/[^\s<>"']+$/i.test(u)) return u;
  if (/^\/(?!\/)[^\s<>"']*$/.test(u)) return u;
  if (/^mailto:[^\s<>"'@]+@[^\s<>"']+$/i.test(u)) return u;
  return null;
}

// ---------- inline: **bold**, *italic*, `code`, ~~strike~~, [text](link), bare https:// links ----------
const INLINE = /(`+)([^`]+?)\1|\*\*(?=\S)([\s\S]+?)\*\*|__(?=\S)([\s\S]+?)__|~~(?=\S)([\s\S]+?)~~|\[([^\]\n]+)\]\(([^)\s]+)\)|(^|[^\w*])\*(?=[^\s*])([^*\n]+?)\*(?![\w*])|(^|[^\w_])_(?=[^\s_])([^_\n]+?)_(?![\w_])|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/;
// (no look-behind: older iPhones can't read it; the character before * or _ is matched and put back as text)

function inline(text: string, key = "i"): ReactNode[] {
  const re = new RegExp(INLINE.source, "g");   // its own copy: inline() calls itself for **bold *inside***
  const out: ReactNode[] = [];
  let last = 0, n = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    last = m.index + m[0].length;
    const k = `${key}.${n++}`;
    if (m[2] !== undefined) out.push(<code key={k}>{m[2]}</code>);
    else if (m[3] !== undefined || m[4] !== undefined) out.push(<strong key={k}>{inline(m[3] ?? m[4], k)}</strong>);
    else if (m[5] !== undefined) out.push(<del key={k}>{inline(m[5], k)}</del>);
    else if (m[6] !== undefined) out.push(link(m[7], inline(m[6], k), k));
    else if (m[9] !== undefined) { if (m[8]) out.push(m[8]); out.push(<em key={k}>{inline(m[9], k)}</em>); }
    else if (m[11] !== undefined) { if (m[10]) out.push(m[10]); out.push(<em key={k}>{inline(m[11], k)}</em>); }
    else if (m[12] !== undefined) out.push(link(m[12], m[12], k));
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function link(href: string, children: ReactNode, key: string) {
  const h = safeHref(href);
  if (!h) return <Fragment key={key}>{children}</Fragment>;
  const external = !h.startsWith("/");
  return <a key={key} href={h} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : { target: "_top" })}>{children}</a>;
}

/** Lines of one paragraph keep their line breaks (the assistant often writes "Label: value" lines). */
function lines(text: string, key: string): ReactNode[] {
  return text.split("\n").flatMap((l, i) => (i ? [<br key={`${key}.br${i}`} />, ...inline(l, `${key}.${i}`)] : inline(l, `${key}.${i}`)));
}

// ---------- tables ----------
function cells(row: string): string[] {
  let s = row.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const out: string[] = []; let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (s[i] === "|") { out.push(cur.trim()); cur = ""; continue; }
    cur += s[i];
  }
  out.push(cur.trim());
  return out;
}

function table(head: string, sep: string, body: string[], key: string) {
  const h = cells(head);
  const al = cells(sep).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
  const rows = body.map(cells);
  // money and number columns line up on the right, as in a spreadsheet, even when the table didn't say so
  const align = h.map((_, c) => al[c] ?? (rows.length && rows.every((r) => !r[c] || NUMERIC.test(r[c].replace(/\*\*/g, ""))) && rows.some((r) => r[c]) ? "right" : undefined));
  return (
    <div key={key} className="md-table" role="region" tabIndex={0} aria-label="Table">
      <table>
        <thead><tr>{h.map((c, i) => <th key={i} style={align[i] ? { textAlign: align[i] as "left" } : undefined}>{inline(c, `${key}.h${i}`)}</th>)}</tr></thead>
        <tbody>{rows.map((r, ri) => (
          <tr key={ri}>{h.map((_, ci) => <td key={ci} style={align[ci] ? { textAlign: align[ci] as "left" } : undefined}>{inline(r[ci] ?? "", `${key}.${ri}.${ci}`)}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

// ---------- lists (nesting by indent) ----------
type Item = { text: string; kids: string[] };
function list(src: string[], key: string): ReactNode {
  const first = src[0].match(BULLET) ?? src[0].match(ORDERED)!;
  const base = first[1].length;
  const ordered = !BULLET.test(src[0]);
  const start = ordered ? Number(first[2]) : 1;
  const items: Item[] = [];
  for (const l of src) {
    const m = l.match(BULLET) ?? l.match(ORDERED);
    if (m && m[1].length <= base + 1) items.push({ text: m[3], kids: [] });
    else if (items.length) {
      if (m || /^\s{2,}\S/.test(l)) items[items.length - 1].kids.push(l);
      else items[items.length - 1].text += "\n" + l.trim();
    }
  }
  const body = items.map((it, i) => (
    <li key={i}>{lines(it.text, `${key}.${i}`)}{it.kids.length ? blocks(dedent(it.kids), `${key}.${i}k`) : null}</li>
  ));
  return ordered ? <ol key={key} start={start !== 1 ? start : undefined}>{body}</ol> : <ul key={key}>{body}</ul>;
}
function dedent(ls: string[]) {
  const ind = Math.min(...ls.filter((l) => l.trim()).map((l) => l.match(/^\s*/)![0].length));
  return ls.map((l) => l.slice(Math.min(ind, l.match(/^\s*/)![0].length)));
}

// ---------- blocks ----------
function blocks(src: string[], key = "b"): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0, n = 0;
  const k = () => `${key}.${n++}`;
  while (i < src.length) {
    const l = src[i];
    if (!l.trim()) { i++; continue; }
    // ``` code ```
    const fence = l.match(/^\s*(```|~~~)\s*([\w+-]*)\s*$/);
    if (fence) {
      const body: string[] = []; i++;
      while (i < src.length && !src[i].trim().startsWith(fence[1])) body.push(src[i++]);
      i++;
      out.push(<pre key={k()}><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const hd = l.match(HEADING);
    if (hd) {
      const lvl = Math.min(Math.max(hd[1].length + 1, 3), 6);   // # and ## in a chat answer are section titles, not page titles
      const Tag = `h${lvl}` as "h3";
      out.push(<Tag key={k()}>{inline(hd[2], key + "h" + n)}</Tag>); i++; continue;
    }
    if (HR.test(l)) { out.push(<hr key={k()} />); i++; continue; }
    if (l.includes("|") && i + 1 < src.length && TABLE_SEP.test(src[i + 1]) && src[i + 1].includes("-")) {
      const head = l, sep = src[i + 1]; const body: string[] = []; i += 2;
      while (i < src.length && src[i].trim() && src[i].includes("|")) body.push(src[i++]);
      out.push(table(head, sep, body, k()));
      continue;
    }
    if (/^\s*>/.test(l)) {
      const q: string[] = [];
      while (i < src.length && /^\s*>/.test(src[i])) q.push(src[i++].replace(/^\s*>\s?/, ""));
      out.push(<blockquote key={k()}>{blocks(q, key + "q" + n)}</blockquote>);
      continue;
    }
    if (BULLET.test(l) || ORDERED.test(l)) {
      const ls: string[] = [];
      const ordered = ORDERED.test(l) && !BULLET.test(l);
      while (i < src.length) {
        const s = src[i];
        if (!s.trim()) {
          // a blank line ends the list unless the next line carries on with another item of the same kind or is indented
          const nx = src[i + 1];
          if (nx && ((ordered ? ORDERED : BULLET).test(nx) || /^\s{2,}\S/.test(nx))) { i++; continue; }
          break;
        }
        if (ls.length && !(BULLET.test(s) || ORDERED.test(s)) && !/^\s+\S/.test(s) && (HEADING.test(s) || s.includes("|") || /^\s*>/.test(s))) break;
        // a top-level item of the other kind starts a new list
        if (ls.length && !/^\s/.test(s) && (ordered ? BULLET.test(s) && !ORDERED.test(s) : ORDERED.test(s))) break;
        ls.push(s); i++;
      }
      out.push(list(ls, k()));
      continue;
    }
    // paragraph: until a blank line or the start of another kind of block
    const p: string[] = [];
    while (i < src.length && src[i].trim()) {
      const s = src[i];
      if (p.length && (HEADING.test(s) || BULLET.test(s) || ORDERED.test(s) || /^\s*(```|~~~|>)/.test(s) ||
        (s.includes("|") && i + 1 < src.length && TABLE_SEP.test(src[i + 1])))) break;
      p.push(s.trim()); i++;
    }
    out.push(<p key={k()}>{lines(p.join("\n"), key + "p" + n)}</p>);
  }
  return out;
}

export default function Markdown({ text, className = "md" }: { text: string; className?: string }) {
  if (!text) return null;
  return <div className={className}>{blocks(text.replace(/\r\n?/g, "\n").split("\n"))}</div>;
}
