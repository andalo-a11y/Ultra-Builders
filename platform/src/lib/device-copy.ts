// Everything this site keeps on a person's device for them, removed whenever the sign-in page shows (after signing
// out or when the session ended). DATA-MAP §8x, §8ae, §8ag, §8ao:
//  - IndexedDB "ub-hub": the Project Hub's copy of the lists ("cols") and, since speed step 2, saves made with no
//    signal and photos waiting to upload ("outbox"), src/hub/shim.ts;
//  - localStorage "ubh-pre:…" (which lists to ask for first), "ubh-lnk:…" (the pictures' storage links),
//    "ubh-dl:…" (unsent daily logs, 0042);
//  - localStorage "ub-msg-outbox": chat messages not sent yet (0029). It was kept across sign-outs before speed step 2
//    and is not per person, so the next person on a shared phone could have sent them: it now goes too;
//  - IndexedDB "ub-hub" also holds clock taps made with no signal (0054, §8ap): they go with the outbox;
//  - localStorage "ub-speed-dev": the random device id of the Hub speed timer (0054, §8aq, src/hub/speedtimer.ts).
export const DEVICE_DB = "ub-hub";
export const DEVICE_KEY_PREFIXES = ["ubh-pre:", "ubh-lnk:", "ubh-dl:"] as const;
export const DEVICE_KEYS = ["ub-msg-outbox", "ub-speed-dev"] as const;

type Store = { readonly length: number; key(i: number): string | null; removeItem(k: string): void };
export function forgetDeviceCopy(env: { indexedDB?: { deleteDatabase(n: string): unknown }; localStorage?: Store } = globalThis as never) {
  try { env.indexedDB?.deleteDatabase(DEVICE_DB); } catch { /* no IndexedDB (private mode): nothing kept */ }
  try {
    const ls = env.localStorage; if (!ls) return;
    const keys: string[] = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k !== null) keys.push(k); }
    for (const k of keys) if (DEVICE_KEY_PREFIXES.some((p) => k.startsWith(p)) || (DEVICE_KEYS as readonly string[]).includes(k)) ls.removeItem(k);
  } catch { /* no storage */ }
}
