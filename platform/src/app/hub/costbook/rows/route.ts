import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { getCtx } from "@/lib/context";
import { loadSettings } from "@/lib/estimator/data";
import { getBook, peekBook } from "@/lib/estimator/book";
import { queryBook, parseQuery } from "@/lib/estimator/book-query";

export const dynamic = "force-dynamic";
const NO_STORE = { "cache-control": "private, no-store" };

// One page of Cost Book rows (speed step 1, owner OK 2026-12-09): /hub/costbook/rows?tab=rates|items|vendors&div=&q=
// &page=&sort=k:dir&fq=&fo=&fw=&fs=&fd= -> {tab,total,page,pages,rows,divs,all,docs?}. The page (/hub/costbook) asks for
// these instead of receiving the whole book. Same access as the page: an active company (staff only; guests have
// none), and staff without the money switch only once the database lets them read cost_items (0036). The rows come
// from the same per-company, per-money-switch book cache the page uses, built with the person's own session, so the
// database's rules decide what is in it; no new data and nothing the page did not already send.
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  if (!ctx.active) return NextResponse.json({ error: "no access" }, { status: 403, headers: NO_STORE });
  const sb = await supabaseServer();
  const cid = ctx.active.id;
  const [{ data: m }, { data: one }] = await Promise.all([
    sb.rpc("my_money", { p_company: cid }),
    sb.from("cost_items").select("id").eq("company_id", cid).limit(1),
  ]);
  const money = m === true;
  if (!money && !one?.length) return NextResponse.json({ error: "no access" }, { status: 403, headers: NO_STORE });
  try {
    const book = await (peekBook(cid, money) ?? loadSettings(sb, cid, ctx.active.name).then((settings) =>
      getBook(sb, cid, settings, new Date().toISOString().slice(0, 10), money)));
    return NextResponse.json(queryBook(book, parseQuery(req.nextUrl.searchParams)), { headers: NO_STORE });
  } catch (e) {
    console.error("costbook rows: load failed", (e as { message?: string })?.message ?? e);
    return NextResponse.json({ error: "failed" }, { status: 503, headers: NO_STORE });
  }
}
