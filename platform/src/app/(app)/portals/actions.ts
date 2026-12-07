"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { isManager } from "@/lib/roles";
import type { Kind, Mode, Screen } from "@/lib/portals";

// Portals (0024). Every action runs as the signed-in staff member; the database decides (owner / admin / office only,
// allow-lists per screen, money rules, EAS Framing refused) and these only pass the choices on.
type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: { message?: string } | null | undefined): { ok: false; error: string } => {
  const m = e?.message ?? "";
  if (/permission denied|row-level security|^Not allowed$/i.test(m)) return { ok: false, error: "You don’t have permission to do that." };
  if (/violates|syntax|column|relation|function/i.test(m)) return { ok: false, error: "Something went wrong saving that. Please try again." };
  return { ok: false, error: m || "Something went wrong. Please try again." };
};
async function sb() { return supabaseServer(); }
async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") throw new Error("NEXT_PUBLIC_SITE_URL is not set");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

export interface ContactIn { id: string | null; name: string; org: string; kind: Kind; trade: string; email: string; phone: string }
export async function saveContact(c: ContactIn): Promise<Result<string>> {
  const ctx = await getCtx();
  if (!ctx.active || !isManager(ctx.active.role)) return { ok: false, error: "You don’t have permission to do that." };
  const { data, error } = await (await sb()).rpc("contact_save", {
    p_company: ctx.active.id, p_id: c.id, p_name: c.name, p_org: c.org, p_kind: c.kind, p_trade: c.trade, p_email: c.email, p_phone: c.phone,
  });
  if (error) return fail(error);
  revalidatePath("/portals");
  return { ok: true, data: data as string };
}

export async function createPortal(contactId: string, projects: string[]): Promise<Result<string>> {
  const { data, error } = await (await sb()).rpc("portal_create", { p_contact: contactId, p_projects: projects });
  if (error) return fail(error);
  revalidatePath("/portals");
  return { ok: true, data: data as string };
}

export async function setPortalProjects(portal: string, projects: string[]): Promise<Result> {
  const { error } = await (await sb()).rpc("portal_set_projects", { p_portal: portal, p_projects: projects });
  if (error) return fail(error);
  revalidatePath("/portals");
  return { ok: true, data: null };
}

export interface ScreenIn { screen: Screen; mode: Mode; fields: string[]; pick: string[] }
export async function saveScreens(portal: string, screens: ScreenIn[]): Promise<Result> {
  const { error } = await (await sb()).rpc("portal_save_screens", { p_portal: portal, p_screens: screens });
  if (error) return fail(error);
  return { ok: true, data: null };
}

export async function deletePortal(portal: string): Promise<Result> {
  const { error } = await (await sb()).rpc("portal_delete", { p_portal: portal });
  if (error) return fail(error);
  revalidatePath("/portals");
  return { ok: true, data: null };
}

export async function portalLink(portal: string): Promise<Result<string>> {
  const { data, error } = await (await sb()).rpc("portal_invite", { p_portal: portal });
  if (error) return fail(error);
  return { ok: true, data: `${await siteUrl()}/invite/${data as string}` };
}

export async function setOfficePhone(phone: string): Promise<Result> {
  const ctx = await getCtx();
  if (!ctx.active) return { ok: false, error: "You don’t have permission to do that." };
  const { error } = await (await sb()).rpc("company_set_contact_phone", { p_company: ctx.active.id, p_phone: phone });
  if (error) return fail(error);
  return { ok: true, data: null };
}

export interface PreviewOut { menu: { screen: Screen; mode: Mode; fields: string[] }[]; rows: Partial<Record<Screen, Record<string, unknown>[]>> }
export async function previewPortal(portal: string, project: string): Promise<Result<PreviewOut>> {
  const { data, error } = await (await sb()).rpc("portal_preview", { p_portal: portal, p_project: project });
  if (error) return fail(error);
  return { ok: true, data: data as PreviewOut };
}

// Items of one screen on one project, for "Let me pick" and for linking items to this person or company.
export interface ItemOut { id: string; title: string; status: string; linked: boolean }
export async function portalItems(portal: string, project: string, coll: string, titleKey: string, tagPage: string | null, org: string | null, kind: Kind): Promise<Result<ItemOut[]>> {
  const ctx = await getCtx();
  if (!ctx.active || !/^[A-Za-z]{1,30}$/.test(coll) || !/^[A-Za-z]{1,30}$/.test(titleKey)) return { ok: false, error: "Bad request." };
  const s = await sb();
  const { data: p } = await s.from("projects").select("hub_ref").eq("id", project).maybeSingle();
  if (!p?.hub_ref) return { ok: false, error: "That project isn’t in the Project Hub." };
  const [{ data, error }, { data: tags }] = await Promise.all([
    s.rpc("hub_read", { p_company: ctx.active.id, p_parent: `projects/${p.hub_ref}/${coll}` }),
    tagPage ? s.from("hub_item_tags").select("doc_id, shared_with, sub_org").eq("project_id", project).eq("page", tagPage) : Promise.resolve({ data: [] }),
  ]);
  if (error) return fail(error);
  const tagOf = new Map(((tags ?? []) as { doc_id: string; shared_with: string; sub_org: string | null }[]).map((t) => [t.doc_id, t]));
  const items = ((data ?? []) as { doc_id: string; data: Record<string, unknown> }[]).map((r) => {
    const t = tagOf.get(r.doc_id);
    const linked = !!t && (kind === "sub"
      ? (t.sub_org ?? "").trim().toLowerCase() === (org ?? "").trim().toLowerCase() && ["subs", "everyone"].includes(t.shared_with)
      : ["client", "everyone"].includes(t.shared_with));
    const title = r.data[titleKey] ?? r.data.title ?? r.data.name ?? r.doc_id;
    return { id: r.doc_id, title: String(titleKey === "number" ? `#${title}${r.data.description ? ` · ${r.data.description}` : ""}` : titleKey === "invoiceNo" ? `${r.data.vendor ?? ""} ${title}` : title).slice(0, 120), status: String(r.data.status ?? (r.data.done ? "done" : "")), linked };
  });
  void portal;
  return { ok: true, data: items.slice(0, 300) };
}

export async function linkItems(portal: string, project: string, screen: Screen, ids: string[], on: boolean): Promise<Result<number>> {
  const { data, error } = await (await sb()).rpc("portal_tag_items", { p_portal: portal, p_project: project, p_screen: screen, p_ids: ids, p_on: on });
  if (error) return fail(error);
  return { ok: true, data: data as number };
}
