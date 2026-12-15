// Server side (and the build's page rendering): both word lists, straight from the source files.
// The browser build swaps this file for ./dicts.client.ts (next.config.ts), so the lists never go into page code.
import en, { type Key } from "./en";
import es from "./es";
import type { Lang } from "./index";

export const DICT: Record<Lang, Record<Key, string>> = { en, es };
