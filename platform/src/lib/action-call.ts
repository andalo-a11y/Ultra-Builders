// Calling a server action from a page that may have been open since before an update (owner report 2026-12-11: the
// Hub's clock panel stayed open across a deploy; tapping a button called an action the new deploy no longer has, the
// server answered 404 "Failed to find Server Action" and the whole panel crashed, so the tap was not saved).
// runAction turns a thrown action call into a normal failed result: with no signal it says so; otherwise the page
// was out of date, so it says "updated, tap again" and reloads the page once so the next tap reaches the new version.
export type ActionRes = { ok: boolean; error?: string; data?: unknown };

export async function runAction<R extends ActionRes>(call: () => Promise<R>, words: { offline: string; updated: string }): Promise<R> {
  try {
    return await call();
  } catch {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    if (!offline && typeof window !== "undefined") setTimeout(() => window.location.reload(), 1500);
    return { ok: false, error: offline ? words.offline : words.updated } as R;
  }
}
