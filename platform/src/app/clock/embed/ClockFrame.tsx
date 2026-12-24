"use client";
// Inside the Hub's clock frame. Talks to the Hub page only through postMessage, and only with this same website:
//  to the Hub:   {type:"ub-clock:state", on, project, ref, since}  after every load and refresh (clock in / out / switch)
//                {type:"ub-clock:close"}                          Esc pressed inside the frame
import { useEffect } from "react";
import TimeClock from "@/app/(app)/time/TimeClock";
import type { TimeEntry } from "@/lib/time";
import type { CrewRow } from "@/app/(app)/time/Crew";

type Props = {
  agreed: boolean; entries: TimeEntry[]; names: Record<string, string>; crew: CrewRow[] | null;
  projects: { id: string; name: string; pinned: boolean }[]; preferProject: string | null; inAt?: string | null; unsure?: { me: boolean; crew: boolean }; crewAccess?: boolean;
};

export default function ClockFrame(props: Props) {
  const open = props.entries.find((e) => !e.clock_out) ?? null;
  const state = { on: !!open, project: open?.project_name ?? "", ref: open?.project_ref ?? "", since: open?.clock_in ?? "" };
  const key = JSON.stringify(state);
  useEffect(() => {
    if (window.parent === window) return;
    window.parent.postMessage({ type: "ub-clock:state", ...state }, location.origin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (window.parent === window) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") window.parent.postMessage({ type: "ub-clock:close" }, location.origin); };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  return <TimeClock {...props} />;
}
