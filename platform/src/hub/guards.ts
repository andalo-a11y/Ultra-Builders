// Form guards added on top of the Projects artifact's page (pass B, 2026-12-09, found by scripts/rehearsal/abuse.cjs).
// The page's money boxes refused empty, zero, negative and letters, but took "1e309" (saved as an invoice with no amount:
// Infinity can't be stored) and amounts like $999,999,999,999,999. Before any Hub form saves, every money box in it
// (invoice amount and paid, estimate, change order, draw requested / funded, a change-order document's cost) must be a
// real number no bigger than $50,000,000, the same ceiling the database puts on stored costs (0021: −10M…50M). A box
// over the limit stops the save and says so in the form's own error line; nothing else about the forms changes.
export const GUARDS_SCRIPT = `(function(){
var MAX = 50000000, BOXES = ["i-amt","i-paid","e-amt","co-amt","x-coamt","d-ramt","d-famt"];
var MSG = {en:"That amount is too large or not a number. The most is $50,000,000.", es:"Esa cantidad es demasiado grande o no es un número. Lo máximo es $50,000,000."};
function num(v){ var s = String(v == null ? "" : v).replace(/[$,\\s]/g, ""); if (!s) return 0; return /^[-+]?(\\d+\\.?\\d*|\\.\\d+)([eE][-+]?\\d+)?$/.test(s) ? Number(s) : NaN; }
document.addEventListener("click", function(e){
  var b = e.target && e.target.closest && e.target.closest("#modal button[id$='-save']"); if (!b) return;
  var modal = document.getElementById("modal"), bad = null;
  BOXES.forEach(function(id){ var el = modal && modal.querySelector("#" + id); if (!el || bad || el.closest("[hidden]")) return;
    var n = num(el.value); if (el.value.trim() && (!isFinite(n) || Math.abs(n) > MAX)) bad = el; });
  if (!bad) return;
  e.preventDefault(); e.stopImmediatePropagation();
  var err = modal.querySelector("[id$='-err']"), m = MSG[window.UB_LANG === "es" ? "es" : "en"];
  if (err) { err.textContent = m; err.hidden = false; } else alert(m);
  try { bad.focus(); bad.setAttribute("aria-invalid", "true"); } catch (x) {}
}, true);
})();`;
