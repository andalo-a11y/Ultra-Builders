// The one short line under a project's name (owner OK 2026-12-10, plan docs/plans/project-notes-cleanup.md §2a):
//   money people:  "Owner: Michael Plank · T&M + 25% · Permit BLD-25-54"
//   everyone else: "Owner: Michael Plank · T&M · Permit BLD-25-54"
//   no facts yet:  the street address only (cut at the first " · ", " — ", "; ", " (" or new line, at most 90
//                  characters), never the old paragraph that used to live in `address`.
// At most 70 characters, cut with "…". Used by All Projects (src/hub/allprojects.ts), the project picker
// (src/hub/picker.ts) and the Project facts card (src/hub/facts.ts); it is pasted into each of those scripts so it works
// whatever order they load in. `facts` comes from the database for all staff (0047); `factsMoney` only reaches money
// people (the database leaves it out for everyone else), so the fee shows only when both the record has it and the
// person is a money person. Plain text only: callers put it in textContent.
// Website pages use the same street-address cut from src/lib/short-address.ts (scripts/facts.test.mjs keeps them equal).
export const FACT_LINE_JS = `
function ubShortAddr(a){ var x = String(a == null ? "" : a).split(/ · | — | - (?=owner\\b)|; | \\(|\\n/i)[0].replace(/\\s+/g, " ").trim(); return x.length > 90 ? x.slice(0, 89).trim() + "…" : x; }
function ubCut(s, n){ s = String(s == null ? "" : s).replace(/\\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).trim() + "…" : s; }
function ubFactWord(k, en){ try { var key = "hub.facts." + k, s = window.UBL ? window.UBL(key) : key; return s && s !== key ? String(s) : en; } catch(e){ return en; } }
function ubFeePct(fm){ if (!fm || typeof fm !== "object") return ""; var f = fm.feePct; if (f === "" || f == null || isNaN(+f)) return ""; return String(Math.round(+f * 100) / 100); }
function ubOpenPermit(f){ var ps = f && Array.isArray(f.permits) ? f.permits : []; for (var i = 0; i < ps.length; i++){ var p = ps[i]; if (p && p.no && !/final(ed)?\\b.*clos|\\bclosed\\b|\\bfinaled\\b/i.test(String(p.status || ""))) return String(p.no); } return ""; }
function ubFactLine(p, money){
  p = p || {}; var f = p.facts && typeof p.facts === "object" ? p.facts : null, fm = money ? p.factsMoney : null, parts = [];
  if (f){
    var who = f.owner && typeof f.owner === "object" ? f.owner.name : "";
    if (who) parts.push(ubFactWord("ownerIs", "Owner:") + " " + ubCut(who, 34));
    var type = f.contract && typeof f.contract === "object" ? ubCut(f.contract.type, 20) : "", fee = ubFeePct(fm);
    if (type || fee) parts.push(type && fee ? type + " + " + fee + "%" : type || "+ " + fee + "%");
    var third = f.status ? ubCut(f.status, 28) : "", pn = ubOpenPermit(f);
    if (!third && pn) third = ubFactWord("permitNo", "Permit") + " " + pn;
    if (third) parts.push(third);
  }
  if (parts.length) return ubCut(parts.join(" · "), 70);
  var a = ubShortAddr(p.address);
  return a && a !== p.name ? ubCut(a, 70) : ubCut(p.type || "", 70);
}
`;
