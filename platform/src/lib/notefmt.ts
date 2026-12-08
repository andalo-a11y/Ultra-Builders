// Structured notes (owner 2026-12-09: "organizing our sub-notes better all across the website").
// One parser for every "Needs Your Call" card and every record note, on the Project Hub page (src/hub/notes.ts runs
// this same function in the browser through parseNote.toString(), so it must stay SELF-CONTAINED: no imports, no
// module-level values, plain syntax) and on the website pages (src/components/NoteText.tsx).
//
// It reads either
//   - structured fields (RULES §5 / §8, 2026-12-09): {question, summary, facts[], assumptions[], opinion[], source}, or
//   - the labelled text runs wrote before that: "Facts: … Assumptions: … Opinion: … Source: <url>", also "Facts —",
//     lowercase, Spanish (Hechos / Supuestos / Opinión), " • " bullets, "Label: value" lines, missing sections.
// and returns sections of short bullets:
//   question  what we need from the person (shown first, bold)
//   summary   one line
//   sections  Facts / Assumptions / Opinion (or "details" when the text names none), each a list of items
//             {label, text, parts}: label = "Paid 11/16" (bold), parts = the pieces of a long item
//   sources   links from "Source:" lines (shown as chips)
// With split (review cards) long text is cut into bullets at numbered items "(1) (2)", sentences and ";" — never
// inside brackets, never after an abbreviation ("approx.", "No.", "e.g."), never inside a number ("A2.1", "$1,234.50").
// It never adds, drops or rewords anything: every character of the input (apart from separators and the section
// words themselves) is in exactly one bullet, label or source.
export type NoteItem = { label: string; text: string; parts: string[] };
export type NoteSection = { key: "facts" | "assumptions" | "opinion" | "details"; items: NoteItem[] };
export type ParsedNote = { question: string; summary: string; sections: NoteSection[]; sources: string[]; rich: boolean; structured: boolean };
export type NoteFields = { question?: unknown; summary?: unknown; facts?: unknown; assumptions?: unknown; opinion?: unknown; source?: unknown; sources?: unknown };

export function parseNote(text: unknown, fields?: NoteFields | null, split?: boolean): ParsedNote {
  var str = function (v: unknown): string { return typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : ""; };
  var list = function (v: unknown): string[] {
    if (typeof v === "string") return v.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (Array.isArray(v)) return v.filter(function (s) { return typeof s === "string" && s.trim(); }).map(function (s) { return String(s).trim(); });
    return [];
  };
  var URL_RE = /https?:\/\/[^\s<>"'`]+|\/_blob\/[0-9a-f]{32}/g;
  var trimUrl = function (u: string): string {
    for (;;) {
      var c = u.slice(-1);
      if (/[.,;:!?'"\]]/.test(c) || (c === ")" && u.split("(").length < u.split(")").length)) u = u.slice(0, -1); else return u;
    }
  };
  var SEC_WORD = "Facts?|Hechos|Assumptions?|Supuestos|Opinions?|Opini[oó]n(?:es)?";
  var secKey = function (w: string): "facts" | "assumptions" | "opinion" {
    var x = w.toLowerCase();
    return /^(fact|hech)/.test(x) ? "facts" : /^(assum|supu)/.test(x) ? "assumptions" : "opinion";
  };
  // "Label: value" — a short label that starts with a capital letter (or digit) and is not a link or a clock time
  var LABEL = /^([A-Z0-9][^:\n]{0,40}?):\s+([\s\S]+)$/;
  var labelOf = function (s: string): [string, string] | null {
    var m = LABEL.exec(s);
    if (!m || /\/\/|https?$/i.test(m[1]) || /^\d{1,2}$/.test(m[1]) || /\d$/.test(m[1]) && /^\d{2}\b/.test(m[2])) return null;
    if (m[1].split(/\s+/).length > 6) return null;
    return [m[1].trim(), m[2].trim()];
  };
  // depth of round/square brackets before each position
  var depthAt = function (s: string): number[] {
    var d = 0, out: number[] = [];
    for (var i = 0; i < s.length; i++) { out.push(d); var c = s[i]; if (c === "(" || c === "[") d++; else if ((c === ")" || c === "]") && d > 0) d--; }
    out.push(d);
    return out;
  };
  var ABBR = /^(?:mr|mrs|ms|dr|st|mt|rd|ave|blvd|inc|co|corp|ltd|no|nos|vs|etc|approx|est|jr|sr|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|ft|sq|min|max|dept|ref|re|fig|incl|attn|ph|ext|wk|yr|mo)$/i;
  // cut points: numbered items, sentence ends, ";" — at bracket depth 0 only
  var pieces = function (s: string): string[] {
    var dep = depthAt(s), cuts: number[] = [], m: RegExpExecArray | null;
    var num = /\s\((\d{1,2})\)\s/g;
    while ((m = num.exec(s))) if (dep[m.index + 1] === 0 && m.index > 0) cuts.push(m.index + 1);
    var sen = /([.!?…])(["'”’]?)\s+(?=[A-Z0-9"“'$(#])/g;
    while ((m = sen.exec(s))) {
      if (dep[m.index] !== 0) continue;
      var before = s.slice(0, m.index), word = (/(\S+)$/.exec(before) || ["", ""])[1].replace(/^[("'“]+/, "");
      if (m[1] === "." && (ABBR.test(word) || /^[A-Za-z]$/.test(word) || /^(?:[A-Za-z]\.)+[A-Za-z]$/.test(word))) continue;
      cuts.push(m.index + m[0].length);
    }
    var semi = /;\s+/g;
    while ((m = semi.exec(s))) if (dep[m.index] === 0) cuts.push(m.index + m[0].length);
    cuts.sort(function (a, b) { return a - b; });
    var out: string[] = [], last = 0;
    cuts.forEach(function (c) { if (c > last) { out.push(s.slice(last, c)); last = c; } });
    out.push(s.slice(last));
    return out.map(function (x) { return x.trim().replace(/;$/, "").trim(); }).filter(Boolean);
  };
  // " · " lists at depth 0 (used for the text right after a section word: "Facts: a · b · c")
  var dots = function (s: string): string[] {
    var dep = depthAt(s), out: string[] = [], last = 0, m: RegExpExecArray | null, re = /\s+·\s+/g;
    while ((m = re.exec(s))) if (dep[m.index] === 0) { out.push(s.slice(last, m.index)); last = m.index + m[0].length; }
    out.push(s.slice(last));
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  };

  // a long piece: sentences / numbered items / ";" first, then " · " lists inside pieces still over 100 characters
  var long = function (s: string): string[] {
    var out: string[] = [];
    pieces(s).forEach(function (p) { if (p.length > 100) dots(p).forEach(function (d) { out.push(d); }); else out.push(p); });
    return out;
  };
  // "… Source: <link> <link>" anywhere in a line: the links become source chips
  var SRC_IN = /(^|\s)(?:Sources?|Fuentes?)\s*:\s*((?:(?:https?:\/\/[^\s<>"'`]+|\/_blob\/[0-9a-f]{32})[\s,]*)+)/gi;
  var pullSources = function (s: string): string {
    return s.replace(SRC_IN, function (_m: string, lead: string, links: string) { (links.match(URL_RE) || []).forEach(function (u: string) { addSource(u); }); return lead; }).trim();
  };
  var res: ParsedNote = { question: str(fields && fields.question), summary: str(fields && fields.summary), sections: [], sources: [], rich: false, structured: false };
  var secs: { [k: string]: NoteSection } = {};
  var sec = function (k: NoteSection["key"]): NoteSection {
    if (!secs[k]) { secs[k] = { key: k, items: [] }; res.sections.push(secs[k]); }
    return secs[k];
  };
  var addSource = function (u: string) { u = trimUrl(u); if (u && res.sources.indexOf(u) < 0) res.sources.push(u); };
  // one line of content into a section; returns false if it was a Source/Summary/Question line
  var special = function (s: string): boolean {
    var m = /^(Sources?|Fuentes?|Links?|Enlaces?)\s*:\s*([\s\S]*)$/i.exec(s);
    var onlyUrls = s.replace(URL_RE, "").replace(/[\s,;·|]+/g, "") === "" && URL_RE.test(s);
    URL_RE.lastIndex = 0;
    if (m || onlyUrls) {
      var body = m ? m[2] : s, rest = body.replace(URL_RE, " ").replace(/[\s,;·|()]+/g, " ").trim();
      URL_RE.lastIndex = 0;
      if (rest) return false;   // "Source: Nick, review rv_x" — words, not a link: keep it as a line
      (body.match(URL_RE) || []).forEach(addSource);
      return true;
    }
    m = /^(Summary|Resumen)\s*:\s*([\s\S]+)$/i.exec(s);
    if (m && !res.summary) { res.summary = m[2].trim(); return true; }
    m = /^(Question|Pregunta)\s*:\s*([\s\S]+)$/i.exec(s);
    if (m && !res.question) { res.question = m[2].trim(); return true; }
    return false;
  };
  var add = function (k: NoteSection["key"], s: string, afterWord: boolean) {
    s = s.trim().replace(/^[-*·•|]\s+/, "").replace(/\s+·$/, "").trim();
    if (!s || special(s)) return;
    s = pullSources(s).replace(/\s*·$/, "");
    if (!s) return;
    var lab = labelOf(s);
    if (lab) {
      var parts = split && lab[1].length > 90 ? long(lab[1]) : [lab[1]];
      sec(k).items.push(parts.length > 1 ? { label: lab[0], text: "", parts: parts } : { label: lab[0], text: lab[1], parts: [] });
      return;
    }
    var bits = afterWord ? dots(s) : [s];
    bits.forEach(function (b) {
      (split ? long(b) : [b]).forEach(function (p) { if (!special(p)) sec(k).items.push({ label: "", text: p, parts: [] }); });
    });
  };

  var given = ["facts", "assumptions", "opinion"].some(function (k) { return list(fields && (fields as Record<string, unknown>)[k]).length > 0; });
  if (given) {
    res.structured = true;
    list(fields && fields.sources).forEach(function (u) { if (/^(https?:\/\/|\/_blob\/)/.test(u)) addSource(u); });
    (["facts", "assumptions", "opinion"] as const).forEach(function (k) {
      list(fields && (fields as Record<string, unknown>)[k]).forEach(function (s) { add(k, s, false); });
    });
  } else {
    var t = str(text);
    // the section words, wherever they start a line, follow a bullet / "·" / sentence end, or are capitalised
    var HEAD = new RegExp("(^|\\n|[\\s.;·•)\\]])\\s*(" + SEC_WORD + ")\\s*(\\([^()]*\\))?\\s*(?::|—|–|-(?=\\s))\\s*", "gi");
    var has = false, m2: RegExpExecArray | null, marks: { at: number; end: number; key: NoteSection["key"]; paren: string }[] = [];
    while ((m2 = HEAD.exec(t))) {
      var lead = m2[1], word = m2[2], at = m2.index + lead.length;
      var prev = t.slice(0, m2.index + (lead === " " ? 0 : lead.length)).replace(/\s+$/, "");
      var lower = word[0] === word[0].toLowerCase();
      // a lowercase "facts:" in the middle of a sentence is just a word
      if (lower && prev && !/[\n.;·•:]$/.test(prev) && !/\n\s*$/.test(t.slice(0, at))) continue;
      marks.push({ at: at, end: m2.index + m2[0].length, key: secKey(word), paren: (m2[3] || "").replace(/^\(|\)$/g, "").trim() });
      has = true;
    }
    var cur: NoteSection["key"] = has ? "facts" : "details";
    var chunks: { key: NoteSection["key"] | null; paren: string; body: string }[] = [];
    var pos = 0;
    marks.forEach(function (mk) { chunks.push({ key: null, paren: "", body: t.slice(pos, mk.at) }); chunks.push({ key: mk.key, paren: mk.paren, body: "" }); pos = mk.end; });
    chunks.push({ key: null, paren: "", body: t.slice(pos) });
    var fresh = false;
    chunks.forEach(function (c) {
      if (c.key) { cur = c.key; fresh = true; if (c.paren) add(cur, c.paren, false); return; }
      var lines = c.body.split(/\n+|\s+•\s+|^\s*•\s*|\s+\|\s+/);
      lines.forEach(function (ln, i) {
        ln = ln.trim().replace(/\s*·$/, "");
        if (!ln) return;
        // a new labelled line after Assumptions / Opinion goes back to the facts (runs list facts as "Label: value")
        if (i > 0 || !fresh) { if ((cur === "assumptions" || cur === "opinion") && labelOf(ln) && has) cur = "facts"; }
        add(cur, ln, fresh && i === 0);
        fresh = false;
      });
    });
  }
  var n = 0, labelled = false;
  res.sections.forEach(function (s) { n += s.items.length; s.items.forEach(function (it) { if (it.label) labelled = true; }); });
  res.sections = res.sections.filter(function (s) { return s.items.length > 0; });
  var plainOne = n === 1 && !labelled && res.sections[0] && res.sections[0].key === "details" && !URL_RE.test(res.sections[0].items[0].text);
  URL_RE.lastIndex = 0;
  res.rich = !!(res.structured || res.summary || res.sources.length || n > 1 || labelled || (n === 1 && !plainOne) || res.sections.some(function (s) { return s.key !== "details"; }));
  return res;
}

// Labelled text for the stored `detail` (the Projects artifact and older screens read only that): the structured
// fields written as "Summary: …", "Facts: …" lines. Inverse of parseNote for structured items.
export function noteToText(f: NoteFields): string {
  var str = function (v: unknown): string { return typeof v === "string" ? v.trim() : ""; };
  var list = function (v: unknown): string[] { return Array.isArray(v) ? v.filter(function (s) { return typeof s === "string" && s.trim(); }).map(function (s) { return String(s).trim(); }) : typeof v === "string" && v.trim() ? [v.trim()] : []; };
  var out: string[] = [];
  if (str(f.summary)) out.push("Summary: " + str(f.summary));
  var block = function (word: string, items: string[]) { if (items.length) out.push(word + ": " + items.join(" • ")); };
  block("Facts", list(f.facts));
  block("Assumptions", list(f.assumptions));
  block("Opinion", list(f.opinion));
  list(f.source).concat(list(f.sources)).forEach(function (u) { if (/^https?:\/\//.test(u) && out.indexOf("Source: " + u) < 0) out.push("Source: " + u); });
  return out.join("\n");
}
