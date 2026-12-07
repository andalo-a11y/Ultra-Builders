// Run control for every playbook (research/playbooks/03 "how the runs actually go"; spec-playbooks-next §4).
// Lessons built in: a run that double-fires must not run twice; "finished" is decided by code from what was actually
// covered (not by the model saying so); the window only advances on success, so a disconnected tool never loses a
// day; and a cost cap stops reading new documents and leaves the rest for the next run instead of failing.
export interface Lock { runId: string; startedAt: string; expiresAt: string }

/** May this run start? One live run per (company, playbook); a stale lock (crashed run) is taken over. */
export function canStart(lock: Lock | null, nowIso: string): { ok: boolean; why: string } {
  if (!lock) return { ok: true, why: "no run in progress" };
  if (Date.parse(lock.expiresAt) <= Date.parse(nowIso)) return { ok: true, why: `previous run ${lock.runId} timed out; taking over` };
  return { ok: false, why: `run ${lock.runId} started ${lock.startedAt} is still going` };
}

/** Window to read: from the last SUCCESSFUL end minus an overlap (late-arriving mail), never more than maxDays back. */
export function runWindow(lastSuccessEnd: string | null, nowIso: string, opts: { overlapHours: number; firstRunDays: number; maxDays: number }): { from: string; to: string; catchUp: boolean } {
  const now = Date.parse(nowIso);
  const first = now - opts.firstRunDays * 86_400_000;
  const floor = now - opts.maxDays * 86_400_000;
  const from = lastSuccessEnd ? Date.parse(lastSuccessEnd) - opts.overlapHours * 3_600_000 : first;
  const clamped = Math.max(Number.isFinite(from) ? from : first, floor);
  return { from: new Date(clamped).toISOString(), to: nowIso, catchUp: !!lastSuccessEnd && Date.parse(lastSuccessEnd) < now - 36 * 3_600_000 };
}

export interface StepResult { step: string; capability: string | null; ok: boolean; gaps: string[]; itemsRead: number; costCents: number; required: boolean }
export interface RunVerdict { status: "ok" | "partial" | "failed"; advanceWindow: boolean; summary: string; gaps: string[]; costCents: number }

/** Decide how the run went from the steps' own results. Required steps (e.g. mail + accounting for Unpaid bills)
 *  must all succeed with no gaps for the window to advance; optional ones only make it "partial". */
export function finishRun(steps: StepResult[]): RunVerdict {
  const gaps = steps.flatMap((s) => s.gaps.map((g) => `${s.step}: ${g}`));
  const costCents = steps.reduce((a, s) => a + s.costCents, 0);
  const reqBad = steps.filter((s) => s.required && (!s.ok || s.gaps.length));
  const optBad = steps.filter((s) => !s.required && (!s.ok || s.gaps.length));
  const status = reqBad.some((s) => !s.ok) ? "failed" : reqBad.length || optBad.length ? "partial" : "ok";
  const read = steps.reduce((a, s) => a + s.itemsRead, 0);
  return {
    status, advanceWindow: reqBad.length === 0, gaps, costCents,
    summary: status === "ok" ? `Done. Read ${read} item${read === 1 ? "" : "s"}.`
      : status === "partial" ? `Done with gaps (${gaps.length}); ${reqBad.length ? "the same window will be read again next run" : "the missed parts are listed"}.`
      : `Didn't finish: ${reqBad.filter((s) => !s.ok).map((s) => s.step).join(", ")} failed. Nothing was lost; the next run covers this window again.`,
  };
}

/** Budget: how many more documents to send to the AI this run. Each doc's estimated cost comes from its page count. */
export function budgetLeft(spentCents: number, capCents: number, nextDocEstimateCents: number): boolean {
  return spentCents + nextDocEstimateCents <= capCents;
}
