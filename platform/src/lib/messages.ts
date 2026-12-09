"use client";
// Messages and plan markup (migration 0029, plan docs/plans/messaging-and-plan-markup.md): the browser side.
// Every read and write is a database function called with the person's own login (anon key + session); the
// database decides who sees what (0029). Nothing here is trusted: it only shapes what the page shows.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Key } from "@/lib/i18n";

export type ConvKind = "everyone" | "group" | "direct";
export type Link = { type: "rfi" | "punch" | "markup" | "sheet"; ref: string } | null;
// project is null for a company chat (0040: staff only, not about a job); company comes with 0040 (absent before it).
export type ConvRow = {
  id: string; project: string | null; company?: string; kind: ConvKind; title: string | null; topic: Link; access: "member" | "oversight";
  others: string[] | null; last: { name: string; at: string; text: string; files: number } | null; unread: number; muted: boolean;
};
export type MsgFile = { id: string; name: string; type: string; size: number; seconds: number | null };
export type Msg = {
  id: string; author: string | null; name: string; kind: "text" | "system"; at: string; mine: boolean; body: string;
  files: MsgFile[]; link: Link; mentions: string[]; replyTo: string | null; edited: boolean; deleted: boolean; removed: boolean;
  earlier?: { action: string; text: string; at: string }[] | null;
};
export type Opened = {
  conversation: { id: string; project: string | null; company?: string; kind: ConvKind; title: string | null; topic: Link; access: "member" | "oversight"; members: { id: string; name: string }[] };
  messages: Msg[]; reads: { user: string; at: string }[];
};
export type Person = { id: string; name: string; kind: "manager" | "field" | "client" | "architect" | "sub" };
export type Settings = { guestToGuest: boolean; clientsInEveryone: boolean; everyoneStaffOnly: boolean };
// One project the person takes part in (staff of the active company, or a guest), with its company.
export type MsgProject = { id: string; name: string; company: string; companyName: string; hubRef: string | null; manager: boolean; staff: boolean };

// The person's own company for company chats (0040): staff of the active company only (null for guests).
export type MsgCompany = { id: string; name: string; manager: boolean };
// A subcontractor from the Hub's list, for New chat (0040 msg_subs, owner/admin/office only).
export type SubPick = {
  id: string; name: string; trade: string | null; emails: string[]; contact: string | null;
  projects: { id: string; name: string }[]; status: "active" | "pending" | "none"; expires: string | null;
};
export type PendingStaff = { id: string; name: string | null; email: string; role: string; expires: string };

// A database function that isn't there yet (the 0040 SQL not run): the page hides that feature instead of failing.
export const missingFn = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function|does not exist/i.test(e.message ?? ""));

export const EDIT_MINUTES = 15;   // owner decision 2026-12-07
export const MAX_BODY = 4000;
export const MAX_FILE = 100 * 1024 * 1024;

// The database's own words → the person's language. Unknown errors get a plain "couldn't" line, never raw text.
export function errKey(e: { message?: string; code?: string } | null | undefined): Key {
  const m = e?.message ?? "";
  if (/bank, card or tax|bank or tax numbers/i.test(m)) return "msg.err.c3";
  if (/need someone from our office/i.test(m)) return "msg.err.mix";
  if (/Only our office posts/i.test(m)) return "msg.err.announce";
  if (/private chat between two people/i.test(m)) return "msg.err.direct";
  if (/15 minutes/i.test(m)) return "msg.err.late";
  if (/very fast|a lot of/i.test(m)) return "msg.err.slow";
  if (/can't be sent|can.t be sent/i.test(m)) return "msg.err.type";
  if (/100 MB/i.test(m)) return "msg.err.big";
  if (/10 minutes/i.test(m)) return "msg.err.voice";
  if (/up to 4,000/i.test(m)) return "msg.err.long";
  if (/Give the group a name/i.test(m)) return "msg.err.groupName";
  if (/A group has/i.test(m)) return "msg.err.groupSize";
  if (/for our team only/i.test(m)) return "msg.err.teamOnly";
  if (/Say briefly/i.test(m)) return "msg.err.reason";
  if (/already on an RFI/i.test(m)) return "plan.err.already";
  if (/use Send to/i.test(m)) return "plan.err.clientRfi";
  if (/short subject/i.test(m)) return "plan.err.subject";
  if (/Write your question/i.test(m)) return "plan.err.question";
  if (/drawing can.t be saved/i.test(m)) return "plan.err.shapes";
  if (/upload didn.t arrive/i.test(m)) return "msg.err.upload";
  if (e?.code === "42501") return "msg.err.notAllowed";
  return "msg.err.generic";
}

type R<T> = { data: T | null; error: { message?: string; code?: string } | null };
export async function rpc<T>(sb: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<R<T>> {
  const { data, error } = await sb.rpc(fn, args);
  return { data: (data ?? null) as T | null, error: error ? { message: error.message, code: error.code } : null };
}

// The phone's outbox id for one message (retries never double-send; the database refuses the same id twice).
export const clientKey = () => "m" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

// Allowed attachment types (same list as private.msg_type_ok and the message-files bucket). Never SVG or HTML.
const TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif",
  pdf: "application/pdf", doc: "application/msword", xls: "application/vnd.ms-excel",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  m4a: "audio/x-m4a", mp3: "audio/mpeg", aac: "audio/aac", webm: "audio/webm", ogg: "audio/ogg", mp4: "video/mp4", mov: "video/quicktime",
  csv: "text/csv", txt: "text/plain",
};
export function fileType(f: File): string | null {
  const ext = (/\.([a-z0-9]+)$/i.exec(f.name)?.[1] ?? "").toLowerCase();
  const t = f.type || TYPES[ext] || "";
  return Object.values(TYPES).includes(t) ? t : TYPES[ext] ?? null;
}

// Photos are redrawn before upload: drops GPS and camera data (owner decision 2026-12-03 #6), max 2560 px.
export async function shrinkPhoto(f: File): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" });
    const k = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    const x = c.getContext("2d"); if (!x) return null;
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height); bmp.close();
    return await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  } catch { return null; }
}

// One attachment: register (msg_new_file), store with the person's own login (storage rule: only the file they
// registered, once), confirm (msg_file_done). Returns the file id to send with the message.
export async function uploadFile(sb: SupabaseClient, conversation: string, file: File | Blob, name: string, type: string, seconds?: number | null):
  Promise<{ id: string } | { error: Key }> {
  let blob: Blob = file, t = type, n = name;
  if (/^image\/(jpeg|png|webp|heic|heif)$/.test(type)) {
    const s = await shrinkPhoto(file as File);
    if (!s) return { error: "msg.err.photo" };
    blob = s; t = "image/jpeg"; n = name.replace(/\.[^.]+$/, "") + ".jpg";
  }
  if (blob.size > MAX_FILE) return { error: "msg.err.big" };
  const reg = await rpc<{ id: string; path: string }>(sb, "msg_new_file", { p_conversation: conversation, p_name: n.slice(0, 255), p_type: t, p_size: blob.size, p_seconds: seconds ?? null });
  if (reg.error || !reg.data) return { error: errKey(reg.error) };
  const up = await sb.storage.from("message-files").upload(reg.data.path, blob, { contentType: t, upsert: false });
  if (up.error) return { error: "msg.err.upload" };
  const done = await rpc(sb, "msg_file_done", { p_file: reg.data.id });
  if (done.error) return { error: errKey(done.error) };
  return { id: reg.data.id };
}

// The address of a conversation and a sheet; links in messages carry ids only, opened with the reader's own rights.
export const convHref = (id: string) => `/messages/${id}`;
export function linkHref(l: Link, project: string, hubRef: string | null): string | null {
  if (!l) return null;
  if (l.type === "markup") return `/plans/${project}?markup=${encodeURIComponent(l.ref)}`;
  if (l.type === "sheet") return `/plans/${project}?sheet=${encodeURIComponent(l.ref)}`;
  if (!hubRef) return null;
  return l.type === "rfi" ? `/hub#rfis` : `/hub#punch`;
}

// Turns "@Name" in what was typed into mention ids (only people in the chat; the database checks again).
export function mentionsIn(text: string, people: { id: string; name: string }[]): string[] {
  const out = new Set<string>();
  for (const p of people) {
    const first = p.name.split(/[\s(]/)[0];
    if (first && new RegExp(`(^|\\s)@${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(text)) out.add(p.id);
  }
  return [...out].slice(0, 20);
}

// Very light check before sending, so people get the warning before the database refuses it (same shapes as
// private.no_c3: 9-digit routing numbers, 13–19 digit runs, SSN/EIN, "account/routing #").
export function looksLikeC3(s: string): boolean {
  const digits = s.replace(/[\s-]/g, "");
  return /\b\d{3}-\d{2}-\d{4}\b/.test(s) || /\b\d{2}-\d{7}\b/.test(s) || /\d{13,19}/.test(digits)
    || /\b(acct|account|routing|aba|ach)\b[^0-9]{0,12}\d{6,}/i.test(s);
}
