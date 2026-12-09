"use client";
// The browser side of translation (plan docs/plans/translation.md): asks /api/translate for many texts at once,
// remembers every answer for this page visit (each text is translated once per language; the database keeps it for
// everyone after that), and never throws: on any problem the reader simply sees the original.
import { needsTranslation } from "./translate-detect";

export type Unsure = { phrase: string; options: string[] };
export type Tx = { from: "en" | "es"; text: string; unsure: Unsure[] } | null;
type Wait = { path: string; field: string; key: string; resolve: (r: Tx) => void };

const cache = new Map<string, Promise<Tx>>();
let queue: Wait[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let off = false;                       // the company or the person has translation off: stop asking for this visit
export const txState = { office: false };
const listeners = new Set<() => void>();
export const onTxChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

async function flush() {
  timer = null;
  const batch = queue.splice(0, 40);
  if (queue.length) timer = setTimeout(flush, 0);
  if (!batch.length) return;
  let results: { path: string; field: string; from?: "en" | "es"; text?: string; unsure?: Unsure[]; skip?: string }[] = [];
  try {
    const r = await fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: batch.map((b) => ({ path: b.path, field: b.field })) }) });
    const j = r.ok ? await r.json() : null;
    if (j && typeof j.office === "boolean") txState.office = j.office;
    results = Array.isArray(j?.results) ? j.results : [];
  } catch { /* offline: show the original */ }
  if (results.some((x) => x.skip === "off")) off = true;
  for (const b of batch) {
    const x = results.find((y) => y.path === b.path && y.field === b.field);
    const ok = x && typeof x.text === "string" && (x.from === "en" || x.from === "es");
    // a failure is not remembered, so the next visit tries again
    if (!ok) cache.delete(b.key);
    b.resolve(ok ? { from: x!.from!, text: x!.text!, unsure: Array.isArray(x!.unsure) ? x!.unsure! : [] } : null);
  }
}

/** The translation of someone else's text for a reader of `lang`, or null (same language, own text, off, failed). */
export function translateText(path: string, field: string, text: string, lang: "en" | "es", mine = false): Promise<Tx> {
  if (mine || off || !text || !needsTranslation(text, lang)) return Promise.resolve(null);
  const key = `${path}|${field}|${lang}|${text}`;
  let p = cache.get(key);
  if (!p) {
    p = new Promise<Tx>((resolve) => queue.push({ path, field, key, resolve }));
    cache.set(key, p);
    if (!timer) timer = setTimeout(flush, 60);   // gather everything a screen shows into one request
  }
  return p;
}

/** "Fix translation": replaces the shared translation (anyone who can read it); office roles may also add a term. */
export async function fixTranslation(path: string, field: string, lang: "en" | "es", text: string, original: string): Promise<boolean> {
  try {
    const r = await fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "fix", path, field, text }) });
    if (!r.ok) return false;
    cache.set(`${path}|${field}|${lang}|${original}`, Promise.resolve({ from: lang === "en" ? "es" : "en", text, unsure: [] }));
    listeners.forEach((f) => f());
    return true;
  } catch { return false; }
}
export async function addTerm(term: string, meaning: string): Promise<"ok" | "not_allowed" | "failed"> {
  try {
    const r = await fetch("/api/translate", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "term", term, meaning }) });
    return r.ok ? "ok" : r.status === 403 ? "not_allowed" : "failed";
  } catch { return "failed"; }
}
