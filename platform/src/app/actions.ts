"use server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { ACTIVE_COMPANY_COOKIE, getCtx } from "@/lib/context";
import type { CompanyRole, GuestRole, Item, Prefs, Visibility } from "@/lib/types";
import { WALLPAPERS, type Branding } from "@/lib/branding";
import { LANG_COOKIE, isLang, type Lang } from "@/lib/i18n";
import { claimsOptions } from "@/lib/supabase/jwks";

// Every action runs as the signed-in user. The database's company-wall rules decide
// whether it is allowed; errors come back as plain messages for the screen.
type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: { message: string } | null | undefined, fallback = "Something went wrong"): { ok: false; error: string } =>
  ({ ok: false, error: friendly(e?.message ?? fallback) });

function friendly(m: string) {
  if (/row-level security|permission denied/i.test(m)) return "You don’t have permission to do that.";
  if (/^Not allowed$/.test(m)) return "You don’t have permission to do that.";
  if (/duplicate key/i.test(m)) return "That already exists.";
  if (/invitations_email_valid/.test(m)) return "Enter a valid email address.";
  if (/costs_amount_bounds/.test(m)) return "That amount is outside the allowed range.";
  if (/files_type_allowed/.test(m)) return "Only photos (JPEG, PNG, WebP) and PDFs can be uploaded.";
  if (/files_size_cap/.test(m)) return "Files must be 25 MB or smaller.";
  if (/check constraint/i.test(m)) return "That’s too long or not in the right format.";
  if (/violates|syntax|column|relation|function/i.test(m)) return "Something went wrong saving that. Please try again.";
  return m;
}

// Invite links use the configured site address. The request's Host header is only trusted on a developer's machine:
// on the live site a forged Host could otherwise put an attacker's address into an invite link (security audit
// 2026-12-06, check 10).
async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") throw new Error("NEXT_PUBLIC_SITE_URL is not set");
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

// ---------- company ----------
export async function createCompany(_: unknown, form: FormData): Promise<Result> {
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { ok: false, error: "Enter your company name." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("create_company", { company_name: name });
  if (error) return fail(error);
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, data as string, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  redirect("/projects?welcome=1");
}

export async function switchCompany(id: string) {
  (await cookies()).set(ACTIVE_COMPANY_COOKIE, id, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

// Language switch (account menu, phone menu, Time clock, sign-in page): remembered on this device (cookie ub_lang)
// and, when signed in, saved to the person's profile with the existing set_my_lang (profiles.lang). The caller
// refreshes the page so every screen swaps.
export async function setMyLang(lang: Lang): Promise<Result> {
  if (!isLang(lang)) return { ok: false, error: "Unknown language." };
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getClaims(undefined, claimsOptions());
  if (auth?.claims?.sub) {
    const { error } = await sb.rpc("set_my_lang", { p_lang: lang });
    if (error) return fail(error);
  }
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

export async function renameCompany(id: string, name: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.from("companies").update({ name: name.trim() }).eq("id", id);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

// ---------- invitations ----------
// create_invitation with the invitee's name (0040, optional). Until 0040 runs the database has no p_name: the invite is
// then made without the name (same as before), so the forms keep working.
async function createInvitation(sb: Awaited<ReturnType<typeof supabaseServer>>, args: Record<string, unknown>, name?: string) {
  const n = (name ?? "").trim();
  if (!n) return sb.rpc("create_invitation", args);
  const r = await sb.rpc("create_invitation", { ...args, p_name: n.slice(0, 120) });
  if (r.error && (r.error.code === "PGRST202" || r.error.code === "42883")) return sb.rpc("create_invitation", args);
  return r;
}

export async function inviteStaff(email: string, role: CompanyRole, name?: string): Promise<Result<string>> {
  const ctx = await getCtx();
  if (!ctx.active) return { ok: false, error: "No company selected." };
  const sb = await supabaseServer();
  const { data, error } = await createInvitation(sb, { p_company: ctx.active.id, p_email: email, p_role: role }, name);
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: `${await siteUrl()}/invite/${data}` };
}

export async function inviteGuest(projectId: string, email: string, role: GuestRole, org: string, name?: string): Promise<Result<string>> {
  const ctx = await getCtx();
  if (!ctx.active) return { ok: false, error: "No company selected." };
  const sb = await supabaseServer();
  const { data, error } = await createInvitation(sb, {
    p_company: ctx.active.id, p_email: email, p_project: projectId, p_guest_role: role, p_org: org || null,
  }, name);
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/people`);
  return { ok: true, data: `${await siteUrl()}/invite/${data}` };
}

export async function revokeInvite(id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.from("invitations").delete().eq("id", id);
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: null };
}

export async function acceptInvite(token: string): Promise<Result<{ company_id: string; project_id: string | null; portal?: boolean }>> {
  const sb = await supabaseServer();
  // A portal sign-in link (0024, "Copy their sign-in link"): the signed-in email must be the contact's.
  if (token.startsWith("pt_")) {
    const { data, error } = await sb.rpc("portal_accept", { p_token: token });
    if (error) return fail(error);
    return { ok: true, data: { company_id: (data as { company_id: string }).company_id, project_id: null, portal: true } };
  }
  const { data, error } = await sb.rpc("accept_invitation", { p_token: token });
  if (error) return fail(error);
  const res = data as { company_id: string; project_id: string | null };
  if (!res.project_id) {
    (await cookies()).set(ACTIVE_COMPANY_COOKIE, res.company_id, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  }
  return { ok: true, data: res };
}

// ---------- people ----------
export async function changeRole(userId: string, role: CompanyRole): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { error } = await sb.from("company_members").update({ role }).eq("company_id", ctx.active!.id).eq("user_id", userId);
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: null };
}

// "Can handle money" switch for a team member (0009): sees and changes bills, invoices, draws, budget, job cost.
export async function setMoney(userId: string, on: boolean): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { error } = await sb.rpc("member_set_money", { p_company: ctx.active!.id, p_user: userId, p_on: on });
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: null };
}

export async function removeMember(userId: string): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { error } = await sb.from("company_members").delete().eq("company_id", ctx.active!.id).eq("user_id", userId);
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: null };
}

export async function setAssignment(projectId: string, userId: string, on: boolean): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { error } = on
    ? await sb.from("project_assignments").insert({ project_id: projectId, user_id: userId, company_id: ctx.active!.id })
    : await sb.from("project_assignments").delete().eq("project_id", projectId).eq("user_id", userId);
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/people`);
  return { ok: true, data: null };
}

export async function removeGuest(projectId: string, userId: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.from("project_guests").delete().eq("project_id", projectId).eq("user_id", userId);
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/people`);
  return { ok: true, data: null };
}

// ---------- projects ----------
// New projects are added in the Project Hub only (one project list, 0016); their website side is made on first use.
export async function updateProject(id: string, patch: Record<string, unknown>): Promise<Result> {
  const sb = await supabaseServer();
  const allowed = ["name", "address", "client_name", "status", "start_date", "end_date"];
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
  const { error } = await sb.from("projects").update(clean).eq("id", id);
  if (error) return fail(error);
  revalidatePath(`/projects/${id}`, "layout");
  return { ok: true, data: null };
}

// Deletes a project and everything in it. Owners/admins only (the database enforces this too).
// The caller must type the project's exact name; its uploaded files are removed from storage first
// so nothing is left behind.
export async function deleteProject(id: string, typedName: string): Promise<Result> {
  const ctx = await getCtx();
  if (!ctx.active || !["owner", "admin"].includes(ctx.active.role)) return { ok: false, error: "Only an owner or admin can delete a project." };
  const sb = await supabaseServer();
  const { data: proj, error: e1 } = await sb.from("projects").select("id, name, company_id").eq("id", id).maybeSingle();
  if (e1) return fail(e1);
  if (!proj || proj.company_id !== ctx.active.id) return { ok: false, error: "That project wasn’t found." };
  if (typedName.trim() !== proj.name.trim()) return { ok: false, error: "The name you typed doesn’t match the project’s name." };
  const { data: files, error: e2 } = await sb.from("files").select("storage_path").eq("project_id", id);
  if (e2) return fail(e2);
  const paths = (files ?? []).map((f) => f.storage_path as string).filter(Boolean);
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await sb.storage.from("project-files").remove(paths.slice(i, i + 100));
    if (error) return fail(error, "Couldn’t remove the project’s files. Nothing was deleted.");
  }
  const { data: gone, error: e3 } = await sb.from("projects").delete().eq("id", id).select("id");
  if (e3) return fail(e3);
  if (!gone?.length) return { ok: false, error: "You don’t have permission to do that." };
  revalidatePath("/projects"); revalidatePath("/home"); revalidatePath("/my-work");
  return { ok: true, data: null };
}

// ---------- items ----------
const ITEM_FIELDS = ["title", "status", "kind", "location", "priority", "due_date", "end_date", "description", "checklist",
  "assignee_ids", "assigned_org", "ball_in_court", "visibility", "position"] as const;

export async function createItem(projectId: string, init: Partial<Item>): Promise<Result<Item>> {
  const sb = await supabaseServer();
  const clean = Object.fromEntries(Object.entries(init).filter(([k]) => (ITEM_FIELDS as readonly string[]).includes(k)));
  const { data, error } = await sb.from("items").insert({ project_id: projectId, title: "Untitled", ...clean }).select("*").single();
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/home"); revalidatePath("/my-work");
  return { ok: true, data: data as Item };
}

export async function updateItem(id: string, patch: Partial<Item>): Promise<Result<Item>> {
  const sb = await supabaseServer();
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => (ITEM_FIELDS as readonly string[]).includes(k)));
  const { data, error } = await sb.from("items").update(clean).eq("id", id).select("*").maybeSingle();
  if (error) return fail(error);
  if (!data) return { ok: false, error: "You don’t have permission to change this item." };
  revalidatePath(`/projects/${(data as Item).project_id}`);
  revalidatePath("/home"); revalidatePath("/my-work");
  return { ok: true, data: data as Item };
}

export async function deleteItem(id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { data, error } = await sb.from("items").delete().eq("id", id).select("project_id").maybeSingle();
  if (error) return fail(error);
  if (!data) return { ok: false, error: "Only owners, admins and office staff can delete items." };
  revalidatePath(`/projects/${data.project_id}`);
  return { ok: true, data: null };
}

export async function setItemCost(itemId: string, amount: number | null, costCode: string | null): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.from("item_costs").upsert({ item_id: itemId, amount, cost_code: costCode || null });
  if (error) return fail(error);
  return { ok: true, data: null };
}

export async function addComment(itemId: string, body: string, shared: boolean): Promise<Result> {
  const sb = await supabaseServer();
  // author is stamped by the database (author_id defaults to the signed-in user)
  const { error } = await sb.from("comments").insert({ item_id: itemId, body: body.trim(), shared });
  if (error) return fail(error);
  return { ok: true, data: null };
}

export async function recordFile(f: { id: string; project_id: string; item_id: string | null; storage_path: string; name: string; content_type: string; size_bytes: number; visibility: Visibility }): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.from("files").insert(f);
  if (error) return fail(error);
  return { ok: true, data: null };
}

// ---------- me ----------
export async function savePrefs(prefs: Prefs): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  // saved views are written only by saveViews: keep the stored ones (a settings page open in another tab
  // must not wipe views saved since)
  const { data: cur } = await sb.from("user_preferences").select("prefs").eq("user_id", ctx.userId).maybeSingle();
  prefs = { ...prefs, views: (cur?.prefs as Prefs | undefined)?.views, background: (cur?.prefs as Prefs | undefined)?.background };   // background: saveMyBackground
  if (JSON.stringify(prefs).length > 64_000) return { ok: false, error: "Couldn’t save your settings." };
  const { error } = await sb.from("user_preferences").upsert({ user_id: ctx.userId, prefs, updated_at: new Date().toISOString() });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

// Messages (0029): the person's own lock-screen preview switch and "seen the review notice" time. Only these two keys.
export async function saveMsgPrefs(patch: { msgPreview?: "on" | "off"; msgNotice?: boolean }): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { data } = await sb.from("user_preferences").select("prefs").eq("user_id", ctx.userId).maybeSingle();
  const prefs: Prefs = { ...((data?.prefs as Prefs) ?? {}) };
  if (patch.msgPreview === "on" || patch.msgPreview === "off") prefs.msgPreview = patch.msgPreview;
  if (patch.msgNotice === true && !prefs.msgNotice) prefs.msgNotice = new Date().toISOString();
  const { error } = await sb.from("user_preferences").upsert({ user_id: ctx.userId, prefs, updated_at: new Date().toISOString() });
  if (error) return fail(error);
  return { ok: true, data: null };
}

// Saved views (lib/views.ts): stores one page's views in the person's own preferences, leaving the rest alone.
// Size-capped so preferences stay small; the page re-checks every stored value against its fields when it reads them.
export async function saveViews(page: string, views: unknown): Promise<Result> {
  if (!/^[a-z0-9:_-]{1,60}$/.test(page)) return { ok: false, error: "Couldn’t save that view." };
  const json = JSON.stringify(views ?? null);
  if (json.length > 32_000) return { ok: false, error: "Too many views on this page. Delete one and try again." };
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { data } = await sb.from("user_preferences").select("prefs").eq("user_id", ctx.userId).maybeSingle();
  const prefs = { ...((data?.prefs as Prefs) ?? {}) };
  const all = { ...((prefs.views as Record<string, unknown>) ?? {}), [page]: JSON.parse(json) };
  if (Object.keys(all).length > 40) return { ok: false, error: "Too many saved views. Reset a page’s views and try again." };
  prefs.views = all;
  const { error } = await sb.from("user_preferences").upsert({ user_id: ctx.userId, prefs, updated_at: new Date().toISOString() });
  if (error) return fail(error);
  return { ok: true, data: null };
}

// Company views (0012 saved_views): settings only. The database checks the role (owner/admin/office), sizes and limits.
export async function saveCompanyView(companyId: string, page: string, id: string | null, name: string, settings: unknown): Promise<Result<string>> {
  if (!/^[a-z0-9:_-]{1,60}$/.test(page)) return { ok: false, error: "Couldn’t save that view." };
  const n = name.trim().slice(0, 40);
  if (!n) return { ok: false, error: "Give the view a name." };
  if (JSON.stringify(settings ?? {}).length > 16_000) return { ok: false, error: "That view is too big to save." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("saved_view_save", { p_company: companyId, p_page: page, p_id: id, p_name: n, p_settings: settings ?? {} });
  if (error) return fail(error);
  return { ok: true, data: data as string };
}

export async function deleteCompanyView(id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("saved_view_delete", { p_id: id });
  if (error) return fail(error);
  return { ok: true, data: null };
}

// Schedule notes from clients and subs (0013 guest_notes). The database checks who may write (guests on the
// project, own notes only) and who may mark them (our staff on the project).
export type GuestNoteKind = "visit" | "on_site" | "note";
export async function saveGuestNote(projectId: string, id: string | null, n: { kind: GuestNoteKind; title: string; details: string; starts: string | null; ends: string | null }): Promise<Result<string>> {
  const title = n.title.trim();
  if (!title) return { ok: false, error: "Add a short title." };
  if (title.length > 120 || n.details.length > 1000) return { ok: false, error: "That’s too long." };
  if (n.kind !== "note" && !n.starts) return { ok: false, error: "Pick a date." };
  const date = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const starts = date(n.starts), ends = date(n.ends) && date(n.ends) !== starts ? date(n.ends) : null;
  if (starts && ends && ends < starts) return { ok: false, error: "The end date is before the start date." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("guest_note_save", { p_project: projectId, p_id: id, p_kind: n.kind, p_title: title,
    p_details: n.details.trim(), p_starts: starts, p_ends: ends });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/notes`);
  return { ok: true, data: data as string };
}

export async function deleteGuestNote(projectId: string, id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("guest_note_delete", { p_id: id });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/notes`);
  return { ok: true, data: null };
}

export async function markGuestNote(projectId: string, id: string, status: "new" | "seen" | "scheduled" | "dismissed"): Promise<Result> {
  if (!["new", "seen", "scheduled", "dismissed"].includes(status)) return { ok: false, error: "Couldn’t update that note." };
  const sb = await supabaseServer();
  const { error } = await sb.rpc("guest_note_mark", { p_id: id, p_status: status });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/notes`);
  revalidatePath("/home");
  return { ok: true, data: null };
}

export async function saveProfile(fullName: string): Promise<Result> {
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { error } = await sb.from("profiles").update({ full_name: fullName.trim() || null }).eq("id", ctx.userId);
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

// ---------- project hub ----------
export async function newHubSyncKey(companyId: string): Promise<Result<string>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_new_sync_key", { p_company: companyId });
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: data as string };
}

// ---------- automatic access by Google Workspace domain (owner only; the database checks) ----------
export async function setCompanyDomain(companyId: string, domain: string | null, role: CompanyRole): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("set_company_domain", { p_company: companyId, p_domain: domain, p_role: role });
  if (error) return fail(error);
  revalidatePath("/settings/company");
  return { ok: true, data: null };
}

// Views shared with clients and subs (0014 view_shares, DATA-MAP §8l). Owner/admin/office only; the database checks
// who may publish, which fields and filters are allowed, and that chosen people are on the project.
export interface ViewShareInput {
  page: "items" | "change-orders"; name: string; audience: "clients" | "subs" | "people"; people: string[];
  fields: string[]; filters: { key: string; op: string; value?: string }[];
  settings: { sort?: { key: string; dir: "asc" | "desc" } | null; group?: string | null; order?: string[] };
}
export async function saveViewShare(projectId: string, id: string | null, v: ViewShareInput): Promise<Result<string>> {
  const name = v.name.trim().slice(0, 40);
  if (!name) return { ok: false, error: "Give the view a name." };
  if (v.audience === "people" && !v.people.length) return { ok: false, error: "Choose at least one person." };
  const filters = v.filters.filter((f) => f.key && f.op).slice(0, 10).map((f) => ({ key: f.key, op: f.op, value: (f.value ?? "").slice(0, 200) }));
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("view_share_save", {
    p_project: projectId, p_page: v.page, p_id: id, p_name: name, p_audience: v.audience,
    p_people: v.audience === "people" ? v.people : [], p_fields: v.fields, p_filters: filters, p_settings: v.settings ?? {},
  });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/client-view`);
  return { ok: true, data: data as string };
}

export async function deleteViewShare(projectId: string, id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("view_share_delete", { p_id: id });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/client-view`);
  return { ok: true, data: null };
}

// ----- Company logo and background (0015, lib/branding.ts). The database checks who may change them (owner, admin)
// and that file names point into the company's own folder; this only merges the change into what's stored.
export async function saveBranding(companyId: string, patch: Partial<Branding>): Promise<Result<Branding>> {
  const keys = ["logo", "bg", "bgFile", "chosen"] as const;
  if (Object.keys(patch).some((k) => !(keys as readonly string[]).includes(k))) return { ok: false, error: "Couldn’t save that." };
  const sb = await supabaseServer();
  const { data: cur, error: e1 } = await sb.from("companies").select("branding").eq("id", companyId).maybeSingle();
  if (e1 || !cur) return fail(e1, "Couldn’t find the company.");
  const next: Branding = { ...((cur.branding as Branding) ?? {}), ...patch };
  for (const k of keys) if (next[k] === null || next[k] === undefined) delete next[k];
  const { data, error } = await sb.from("companies").update({ branding: next }).eq("id", companyId).select("branding").maybeSingle();
  if (error) return fail(error, "Couldn’t save that.");
  if (!data) return { ok: false, error: "Only owners and admins can change the company’s look." };
  revalidatePath("/", "layout");
  return { ok: true, data: data.branding as Branding };
}

// The person's own background (My settings), or "company" to use the company's.
export async function saveMyBackground(choice: string): Promise<Result> {
  if (choice !== "company" && !WALLPAPERS.some((w) => w.id === choice)) return { ok: false, error: "Unknown background." };
  const ctx = await getCtx();
  const sb = await supabaseServer();
  const { data: cur } = await sb.from("user_preferences").select("prefs").eq("user_id", ctx.userId).maybeSingle();
  const prefs: Prefs = { ...((cur?.prefs as Prefs) ?? {}) };
  if (choice === "company") delete prefs.background; else prefs.background = choice;
  const { error } = await sb.from("user_preferences").upsert({ user_id: ctx.userId, prefs, updated_at: new Date().toISOString() });
  if (error) return fail(error);
  revalidatePath("/", "layout");
  return { ok: true, data: null };
}

// One project list (0016): owners/admins match an existing website project to a Hub project, or undo it.
// Nothing is deleted either way; the database checks who may do it and that the Hub project exists.
export async function linkHubProject(projectId: string, ref: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("link_hub_project", { p_project: projectId, p_ref: ref });
  if (error) return fail(error);
  revalidatePath("/projects", "layout");
  return { ok: true, data: null };
}
export async function unlinkHubProject(projectId: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("unlink_hub_project", { p_project: projectId });
  if (error) return fail(error);
  revalidatePath("/projects", "layout");
  return { ok: true, data: null };
}

// ----- Share builder for Hub projects (0018). Owner/admin/office only; the database checks who, what and which details.
type HubShareInput = { page: string; name: string; audience: string; people: string[]; fields: string[]; filters: unknown[]; pick: string[] };
export async function saveHubShare(projectId: string, id: string | null, v: HubShareInput): Promise<Result<string>> {
  const name = v.name.trim();
  if (!name) return { ok: false, error: "Give this share a name (e.g. “Punch list for the owners”)." };
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_share_save", { p_project: projectId, p_page: v.page, p_id: id, p_name: name.slice(0, 40),
    p_audience: v.audience, p_people: v.people, p_fields: v.fields, p_filters: v.filters, p_pick: v.pick });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: data as string };
}
export async function previewHubShare(projectId: string, v: Omit<HubShareInput, "name" | "audience" | "people">): Promise<Result<{ fields: string[]; rows: Record<string, unknown>[] }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_share_preview", { p_project: projectId, p_page: v.page, p_fields: v.fields, p_filters: v.filters, p_pick: v.pick });
  if (error) return fail(error);
  return { ok: true, data: data as { fields: string[]; rows: Record<string, unknown>[] } };
}
export async function deleteHubShare(projectId: string, id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("view_share_delete", { p_id: id });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: null };
}
// ---------- share builder v2 (0022): one page per person or group ----------
type PortalInput = { name: string; audience: string; org: string | null; people: string[]; sections: { page: string; mode: string; fields: string[]; pick: string[]; filters: unknown[] }[] };
export async function savePortal(projectId: string, id: string | null, v: PortalInput): Promise<Result<string>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_portal_save", { p_project: projectId, p_portal: id, p_name: v.name.trim().slice(0, 40),
    p_audience: v.audience, p_org: v.org, p_people: v.people, p_sections: v.sections });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: data as string };
}
export async function previewPortal(projectId: string, v: Omit<PortalInput, "name">, as: string | null = null): Promise<Result<{ as: { role: string; org: string | null }; sections: { page: string; hidden: boolean; rows: Record<string, unknown>[] }[] }>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_portal_preview", { p_project: projectId, p_audience: v.audience, p_org: v.org, p_people: v.people, p_sections: v.sections, p_as: as });
  if (error) return fail(error);
  return { ok: true, data };
}
export async function deletePortal(projectId: string, id: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("hub_portal_delete", { p_portal: id });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: null };
}
export async function saveItemTags(projectId: string, page: string, ids: string[], sharedWith: string, subOrg: string | null): Promise<Result<number>> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("hub_item_tags_save", { p_project: projectId, p_page: page, p_ids: ids, p_shared_with: sharedWith, p_sub_org: subOrg });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: data as number };
}
export async function setCostPlus(projectId: string, on: boolean): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("project_set_cost_plus", { p_project: projectId, p_on: on });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}`, "layout");
  return { ok: true, data: null };
}
// A client or sub asks a question on a project whose RFIs are shared with them. It goes to the office as "Submitted".
export async function submitGuestRfi(projectId: string, subject: string, question: string, reference: string): Promise<Result> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc("guest_rfi_submit", { p_project: projectId, p_subject: subject, p_question: question, p_reference: reference });
  if (error) return fail(error);
  revalidatePath(`/projects/${projectId}/shared/hub-rfis`);
  return { ok: true, data: null };
}
