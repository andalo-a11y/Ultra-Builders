// node --no-warnings --experimental-strip-types src/lib/translate-detect.test.mjs
import { guessLang, needsTranslation } from "./translate-detect.ts";
let fails = 0;
const want = (t, l) => { const g = guessLang(t); if (g !== l) { fails++; console.log(`FAIL: "${t}" → ${g}, wanted ${l}`); } };
want("ya quedo la tablaroca en la cocina", "es");
want("Falta resanar la pared del baño", "es");
want("mañana llega la troca", "es");
want("ahorita voy", "es");
want("colgamos tablaroca en el bano", "es");
want("la tabla no esta derecha", "es");
want("Rehearsal: ya quedo el trim de la puerta, falta pintura", "es");
want("The drywall in the kitchen is done", "en");
want("Please check the trim tomorrow", "en");
want("Need more screws", "en");
want("hung drywall in the bathroom", "en");
want("Rehearsal: the trim on the back door is done", "en");
want("drywall", null);
want("RFI 12", null);
want("ok", null);
want("", null);
if (needsTranslation("The trim is done", "en")) { fails++; console.log("FAIL: English sent for an English reader"); }
if (!needsTranslation("The trim is done", "es")) { fails++; console.log("FAIL: English not sent for a Spanish reader"); }
console.log(fails ? `${fails} FAILED` : "ALL LANGUAGE-GUESS CHECKS PASSED");
process.exit(fails ? 1 : 0);
