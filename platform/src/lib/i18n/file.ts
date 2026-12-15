// Server only: each language's word list as a code file named by its content (/i18n/<lang>.<hash>.js), for the
// browser (src/lib/i18n/dicts.client.ts). Only the fixed words of the app (src/lib/i18n/en.ts, es.ts), which are
// public: no records, names or personal data. Served by src/app/i18n/[file]/route.ts; named in the root layout.
import { createHash } from "node:crypto";
import { DICT } from "./dicts";
import { LANGS, type Lang } from "./index";

export const DICT_FILE = /^(en|es)\.[0-9a-f]{16}\.js$/;
const files = new Map<string, string>();
const urls = {} as Record<Lang, string>;
for (const lang of LANGS) {
  // JSON text inside the script; "<" escaped so no word can ever close a script tag
  const json = JSON.stringify(DICT[lang]).replace(/</g, "\\u003c");
  const body = `(self.__UB_DICT=self.__UB_DICT||{})[${JSON.stringify(lang)}]=JSON.parse(${JSON.stringify(json)});`;
  const file = `${lang}.${createHash("sha256").update(body).digest("hex").slice(0, 16)}.js`;
  files.set(file, body);
  urls[lang] = `/i18n/${file}`;
}
export const dictUrl = (lang: Lang) => urls[lang];
export const dictFile = (file: string) => (DICT_FILE.test(file) ? files.get(file) : undefined);
