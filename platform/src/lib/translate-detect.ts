// Which language a piece of typed text is in: a local word check, nothing is sent anywhere (plan
// docs/plans/translation.md "Which text gets sent"). Only text that looks like the OTHER language than the reader's is
// sent to the translator, so most English text for English readers never leaves the app.
// Written for crew text: no accents, misspellings and Spanglish are normal, so it counts common short words in each
// language rather than spelling. Trade words both languages use (drywall, trim, punch, RFI) count for neither.
// Self-contained on purpose: the Project Hub page runs the same function through toString (src/hub/translate.ts).
export function guessLang(text: string): "en" | "es" | null {
  const ES = " el la los las un una unos unas que de del en y o pero por para con sin si ya esta estan esto este eso ese hay es son fue muy mas bien mal aqui alli ahi donde cuando como porque pues tambien todavia ahorita orita luego despues antes manana hoy ayer nada todo todos algo mucho poco falta faltan necesito necesitamos ocupamos ocupo tengo tenemos tiene voy vamos va van hacer hice hicimos quedo quedó listo lista terminamos terminado acabamos acabe puse pusimos traer llega llegue llegan troca jefe material pared piso techo puerta ventana baño bano cocina cuarto clavos tornillos tablaroca yeso pintura cemento madera lamina mi tu su nos les le lo al se te ella ellos usted gracias hola favor dia dias semana trabajo obra sacar poner revisar arreglar resanar ";
  const EN = " the an and or but of to in on at for with without not yes is are was were be been this that these those there here it its we they you he she i my our your their will would can could should need needs done finished tomorrow today yesterday please thanks thank have has had get got going go come came check fix still also just all some any what when where why how left right wall floor ceiling door window room kitchen bathroom ";
  const words = String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").match(/[a-zñ]+/g) || [];
  if (!words.length) return null;
  let es = 0, en = 0;
  for (const w of words) { if (ES.indexOf(" " + w + " ") >= 0) es++; if (EN.indexOf(" " + w + " ") >= 0) en++; }
  // Spanish-only letters and marks are a strong sign
  if (/[ñ¿¡]/.test(String(text))) es += 2;
  if (/[áéíóú]/i.test(String(text))) es += 1;
  if (es === en) return null;
  const best = es > en ? "es" : "en", hi = Math.max(es, en), lo = Math.min(es, en);
  // one short word is enough for a one- or two-word note ("ya quedo", "done"); longer text needs a clear lead
  if (words.length <= 3 ? hi >= 1 : hi >= 2 && hi >= lo * 1.5) return best;
  return null;
}

/** Should this text be sent for a reader of `lang`? Only when it looks like the other language. */
export function needsTranslation(text: string, lang: "en" | "es") {
  const g = guessLang(text);
  return g !== null && g !== lang;
}
