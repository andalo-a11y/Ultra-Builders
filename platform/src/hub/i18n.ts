// The Project Hub page in the person's language (plan docs/adr/plan-spanish.md, step 1).
//  - HUB_I18N_HEAD(lang): runs before the page's own script. Puts the person's words in window.UBL(key, vars)
//    (the "hub." keys of src/lib/i18n/en.ts / es.ts) and the date language in window.UB_LOCALE. The page's script
//    reads them through LB() and LOC, which the page fixes in scripts/hub-i18n-fixes.mjs add.
//  - HUB_I18N_SCRIPT: runs after the page is built and relabels the fixed parts of the page itself (side menu tab
//    names, top bar, title block), which are plain HTML in the artifact.
// What people type (titles, notes, names) is never touched.
import { hubWords, locale, t, type Lang } from "@/lib/i18n";

const json = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c");

// guest: clients and subs (Portals) see "Draws", not the staff label "Loan Draws" (no lender wording for guests).
// A key with no words comes back as the key itself, and the page writes it as HTML; the page builds some keys from
// record values (LB("hub.p.st." + x.status)), so that fallback is escaped (security audit 2026-12-07, check 11;
// tested by scripts/rehearsal/attacks14.cjs). Real keys have no & < > " ' and come back unchanged.
// A draw with a name instead of a number (owner 2026-12-10: "Retainer") is called by its name, not "Draw Retainer":
// hub.m.drawN returns the value it was given (already escaped by the caller where the page escapes it).
export function hubI18nHead(lang: Lang, guest = false) {
  const words = guest ? { ...hubWords(lang), "hub.tab.draws": t(lang, "hub.tab.drawsGuest") } : hubWords(lang);
  return `window.UB_LANG=${json(lang)};window.UB_LOCALE=${json(locale(lang))};try{document.documentElement.lang=${json(lang)};}catch(e){}
(function(){var W=${json(words)},has=Object.prototype.hasOwnProperty;
window.UBL=function(k,v){if(k==="hub.m.drawN"&&v&&has.call(v,"n")&&!/^\\s*(\\d|$)/.test(String(v.n)))return String(v.n);var s=has.call(W,k)?W[k]:String(k).replace(/[&<>"']/g,function(c){return "&#"+c.charCodeAt(0)+";";});if(v)s=String(s).replace(/\\{(\\w+)\\}/g,function(m,x){return has.call(v,x)?String(v[x]):m;});return s;};})();`;
}

// Static parts of the artifact's page: [selector, what to change, key]. "text" = the element's first text (keeps a
// count badge inside it), "aria" / "tip" / "title" = that attribute.
const STATIC: [string, "text" | "aria" | "tip" | "title", string][] = [
  ["#top-dates", "aria", "hub.top.lookaheadAria"], ["#top-dates", "tip", "hub.top.lookahead"],
  ["#top-log", "aria", "hub.top.log"], ["#top-log", "tip", "hub.top.log"],
  ["#top-home > span", "text", "hub.top.home"], ["#top-cal > span:not(.ibadge)", "text", "hub.top.calendar"],
  ["#top-inv > span", "text", "hub.top.invoices"], ["#btn-settings > span", "text", "hub.top.settings"],
  ["#top-bell", "aria", "hub.top.bell"], ["#top-bell", "tip", "hub.top.bell"],
  ["#top-search", "aria", "hub.top.search"], ["#top-search", "tip", "hub.top.search"],
  ["#top-proj .sr", "text", "hub.top.project"], ["#proj-sel", "aria", "hub.top.chooseProject"],
  [".tb-project > .label", "text", "hub.tb.label"],
  ["header.topbar", "aria", "hub.top.mainMenu"], ["nav.tb-c", "aria", "hub.top.main"], ["header.titleblock", "aria", "hub.top.project"],
  ["nav.side", "aria", "hub.top.sections"],
];
const TB_LABELS: [string, string][] = [["#tb-lender", "hub.tb.lender"], ["#tb-loanno", "hub.tb.loanNo"], ["#tb-loan", "hub.tb.loanAmt"], ["#tb-asof", "hub.tb.asOf"]];

export const HUB_I18N_SCRIPT = `(function(){
var L=window.UBL;if(!L)return;
function set(el,how,s){if(!el)return;if(how==="aria")el.setAttribute("aria-label",s);else if(how==="tip")el.setAttribute("data-tip",s);else if(how==="title")el.title=s;
  else{var n=el.firstChild;if(n&&n.nodeType===3)n.nodeValue=s;else el.insertBefore(document.createTextNode(s),el.firstChild);}}
// side menu names in every language (owner 2026-12-08 renamed some: "Draws", "Takeoff", "From Clients & Subs")
document.querySelectorAll(".side-btn[data-tab]").forEach(function(b){var k="hub.tab."+b.dataset.tab,s=L(k);if(s===k)return;
  b.setAttribute("aria-label",s);if(b.hasAttribute("data-tip"))b.setAttribute("data-tip",s);set(b.querySelector(".side-lbl"),"text",s);});
if(window.UB_LANG==="en")return;
${json(STATIC)}.forEach(function(x){document.querySelectorAll(x[0]).forEach(function(el){set(el,x[1],L(x[2]));});});
${json(TB_LABELS)}.forEach(function(x){var v=document.querySelector(x[0]);var l=v&&v.parentNode.querySelector(".label");if(l)l.textContent=L(x[1]);});
// plan-spanish step 2: static HTML marked by scripts/hub-i18n-office.mjs (data-l = first text, keeping a trailing
// space before a badge; data-l-ph / -aria / -title = that attribute). Plain text and attributes only, never HTML.
document.querySelectorAll("[data-l]").forEach(function(el){var n=el.firstChild,s=L(el.getAttribute("data-l"));
  if(n&&n.nodeType===3){n.nodeValue=s+(/\\s$/.test(n.nodeValue)?" ":"");}else el.insertBefore(document.createTextNode(s),el.firstChild);});
[["data-l-ph","placeholder"],["data-l-aria","aria-label"],["data-l-title","title"]].forEach(function(a){
  document.querySelectorAll("["+a[0]+"]").forEach(function(el){el.setAttribute(a[1],L(el.getAttribute(a[0])));});});
})();`;
