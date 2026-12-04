import { redirect } from "next/navigation";
import { getCtx } from "@/lib/context";
import Preview from "./Preview";
export const metadata = { title: "Time · new design preview" };

// Look-only preview of the redesigned time clock (owner review before building it for real).
// Sample people and times only. Nothing on this page reads or saves time entries.
export default async function TimePreviewPage() {
  const ctx = await getCtx();
  if (!ctx.active) redirect("/my-work");
  return <Preview />;
}
