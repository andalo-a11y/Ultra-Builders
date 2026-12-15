// Browser side: the word list of the page's language, loaded by the root layout as its own file before any page code
// runs (<script src="/i18n/<lang>.<hash>.js">, src/app/i18n/[file]/route.ts). It sets self.__UB_DICT[lang]. The
// browser keeps that file a year (a new version has a new name), so it is downloaded once per change, not per page.
// A list that is not there reads as empty: t() then shows English if loaded, else the key (never crashes).
import type { Key } from "./en";
import type { Lang } from "./index";

type Lists = Partial<Record<Lang, Record<Key, string>>>;
const lists = (): Lists => ((globalThis as { __UB_DICT?: Lists }).__UB_DICT ?? {});
const EMPTY = {} as Record<Key, string>;
export const DICT: Record<Lang, Record<Key, string>> = {
  get en() { return lists().en ?? EMPTY; },
  get es() { return lists().es ?? EMPTY; },
};
