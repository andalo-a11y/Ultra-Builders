// Speed step 2 (owner OK 2026-12-11, docs/plans/offline-and-local-copy.md, DATA-MAP §8ao): the rules for saves made
// with no signal, as plain browser JavaScript. The same text runs in the Project Hub page (src/hub/shim.ts) and in the
// unit tests (scripts/offline.test.mjs), so what is tested is exactly what runs. Plain ES5-style code inside
// String.raw: no backticks and no dollar-brace in it (backslashes are written once).
//
//  - isMoney(path, data): money is never saved offline. The database's own rule (private.hub_is_money, 0007) plus the
//    project record (contract, budget, loan number, status) and a document carrying a change-order amount (coAmount,
//    0023). Money screens always save live.
//  - add(queue, entry): a waiting save joins the queue; several edits of one record become one entry that keeps the
//    FIRST version it was based on (what the person saw before going offline) and the LATEST wanted record.
//  - decide(entry, server): what to do with a waiting save once signal is back, given the record as the server has it
//    now: send it (with the server's version, so the database still checks), combine it with someone else's change
//    of other fields, or stop and ask ("This changed while you were offline") when the same field changed, or the
//    record was deleted, meanwhile. Never a silent overwrite.
//  - keepMine(entry, server): the person chose "Keep mine": their changed fields on top of the server's version, sent
//    with that version (if it changed again, the database refuses and the question comes back).
//  - relink(queue, localId, realId): a photo taken offline gets its real file id when it uploads; the saves that
//    mention it are rewritten.
//  - fresh(queue, scope, now): which waiting saves may still be sent: this person's scope only, 14 days at most.
export const OFFLINE_CORE_JS = String.raw`
var UBO = (function(){
  "use strict";
  var KEEP_MS = 14 * 864e5;
  // ---- the same value whatever the key order (also used by the page's online saves) ----
  function isList(v){ return Object.prototype.toString.call(v) === "[object Array]"; }
  function canon(v){
    if (isList(v)) return "[" + v.map(canon).join(",") + "]";
    if (v && typeof v === "object") return "{" + Object.keys(v).sort().filter(function(k){ return v[k] !== undefined; }).map(function(k){ return JSON.stringify(k) + ":" + canon(v[k]); }).join(",") + "}";
    return v === undefined ? "undefined" : JSON.stringify(v);
  }
  function same(a, b){ return canon(a) === canon(b); }
  function clone(v){ return v === undefined || v === null ? v : JSON.parse(JSON.stringify(v)); }
  // bookkeeping fields every save rewrites (not something two people "both changed")
  var STAMP = {updatedAt: 1, updatedBy: 1, updatedByName: 1};
  // lists (comments, attachments, ...): theirs, plus what I added, minus what I removed
  function mergeList(b, m, t){
    var key = function(x){ return x && typeof x === "object" && x.id !== undefined ? "id:" + x.id : "j:" + canon(x); };
    var inB = {}, inM = {}, inT = {}, out = [];
    (b || []).forEach(function(x){ inB[key(x)] = 1; }); m.forEach(function(x){ inM[key(x)] = 1; }); t.forEach(function(x){ inT[key(x)] = 1; });
    t.forEach(function(x){ var k = key(x); if (!(inB[k] && !inM[k])) out.push(x); });
    m.forEach(function(x){ var k = key(x); if (!inB[k] && !inT[k]) out.push(x); });
    return out;
  }
  function merge3(base, mine, theirs){
    var out = {}, keys = {}; [base, mine, theirs].forEach(function(o){ Object.keys(o || {}).forEach(function(k){ keys[k] = 1; }); });
    Object.keys(keys).forEach(function(k){ var b = (base || {})[k], m = (mine || {})[k], t = (theirs || {})[k];
      var v = STAMP[k] ? (m !== undefined ? m : t) : same(m, b) ? t : same(t, b) ? m
        : isList(m) && isList(t) && (b === undefined || isList(b)) ? mergeList(b, m, t) : m;
      if (v !== undefined) out[k] = v; });
    return out;
  }
  // the fields both people changed to different values (lists are combined instead, see mergeList)
  function clash(base, mine, theirs){
    var keys = {}, out = []; [base, mine, theirs].forEach(function(o){ Object.keys(o || {}).forEach(function(k){ keys[k] = 1; }); });
    Object.keys(keys).forEach(function(k){ var b = (base || {})[k], m = (mine || {})[k], t = (theirs || {})[k];
      if (STAMP[k] || same(m, b) || same(t, b) || same(m, t)) return;
      if (isList(m) && isList(t) && (b === undefined || isList(b))) return;
      out.push(k); });
    return out;
  }
  // the fields this person changed (their record vs. what it was before)
  function pick(want, before){ var o = {}; Object.keys(want || {}).forEach(function(k){ if (!same(want[k], (before || {})[k])) o[k] = want[k]; }); return o; }

  // ---- money is never saved offline ----
  var MONEY_TOP = {review: 1, runs: 1, ops: 1};
  var MONEY_SUB = {invoices: 1, estimates: 1, draws: 1, changeOrders: 1, review: 1, jobcost: 1};
  function blank(v){ return v === undefined || v === null || v === 0 || (typeof v === "string" && /^\s*\$?\s*0*(\.0*)?\s*$/.test(v)); }
  function isMoney(path, data){
    var s = String(path || "").split("/");
    if (MONEY_TOP[s[0]]) return true;                                        // company-wide review, sync runs, the A/P sheet
    if (s[0] !== "projects") return true;                                    // anything unknown: live only
    if (s.length <= 2) return true;                                          // the project record: contract, budget, loan number, status
    if (MONEY_SUB[s[2]]) return true;                                        // bills, estimates, draws, change orders, review, job cost
    if (s[2] === "documents" && s.length === 4 && data && typeof data === "object" && !blank(data.coAmount)) return true;   // a change-order amount (0023)
    return false;
  }

  // ---- the queue: [{id, s (scope), at, path, op, data, want, before, base, isNew} | {id, s, at, file: {lid, name, type, size}}
  //      | {id, s, at, clock: {action, at, project, name, lat, lng, acc, lunch}}] ----
  // A clock tap (0054) is never combined with anything: each tap is sent on its own, in order, with the time it was made.
  function add(q, e){
    if (e.file || e.clock) { q.push(e); return q; }
    for (var i = q.length - 1; i >= 0; i--) {
      var x = q[i]; if (x.file || x.clock || x.path !== e.path || x.s !== e.s) continue;
      // one entry per record: based on what was seen first, ending as wanted last
      if (e.op === "delete") { if (x.isNew) { q.splice(i, 1); return q; } x.op = "delete"; x.data = null; x.want = undefined; }
      else if (x.op === "merge" && e.op === "merge") { x.data = Object.assign({}, x.data || {}, e.data || {}); x.want = e.want; }
      else { x.op = "set"; x.data = clone(e.want); x.want = e.want; }
      // it moves to the end with the newest edit's id, so it is sent after anything it may now mention (a photo
      // taken offline after the record was first changed)
      x.at = e.at; x.id = e.id; q.splice(i, 1); q.push(x);
      return q;
    }
    q.push(e); return q;
  }
  function fresh(q, scope, now){ return q.filter(function(x){ return x && x.s === scope && typeof x.at === "number" && x.at > now - KEEP_MS; }); }
  // what to send once signal is back. server = {exists, data, v} as /api/hub/read answers it now
  function decide(e, server){
    var t = server && server.exists ? server.data : undefined, tv = server && typeof server.v === "number" ? server.v : undefined;
    if (e.op === "delete") {
      if (t === undefined) return {action: "drop"};                                        // already gone
      if ((typeof e.base === "number" && tv === e.base) || same(t, e.before)) return {action: "send", op: "delete", data: null, base: undefined};
      return {action: "conflict", fields: Object.keys(pick(t, e.before)), theirs: t, tv: tv};  // they changed what I deleted
    }
    if (e.isNew) {
      if (t === undefined) return {action: "send", op: "set", data: clone(e.want), base: -1};
      return {action: "conflict", fields: clash({}, e.want, t), theirs: t, tv: tv};
    }
    if (t === undefined) return {action: "gone"};                                          // deleted while I was offline
    var unchanged = (typeof e.base === "number" && tv === e.base) || same(t, e.before);
    if (unchanged || same(t, e.want)) return e.op === "merge"
      ? {action: "send", op: "merge", data: pick(e.want, e.before), base: tv}
      : {action: "send", op: "set", data: clone(e.want), base: tv};
    var cf = clash(e.before, e.want, t);
    if (cf.length) return {action: "conflict", fields: cf, theirs: t, tv: tv};
    var m = merge3(e.before, e.want, t);                                                   // other fields: both kept
    return {action: "send", op: "set", data: m, base: tv, merged: true};
  }
  function keepMine(e, server){
    var t = server && server.exists ? server.data : undefined, tv = server && typeof server.v === "number" ? server.v : undefined;
    if (e.op === "delete") return t === undefined ? {action: "drop"} : {action: "send", op: "delete", data: null, base: undefined};
    if (t === undefined) return {action: "send", op: "set", data: clone(e.want), base: -1};
    var mine = e.isNew ? clone(e.want) : pick(e.want, e.before);
    return {action: "send", op: "set", data: Object.assign({}, t, mine), base: tv};
  }
  // a photo kept offline got its real id: rewrite the waiting saves (and anything else holding the local id)
  function swapIds(v, lid, rid){ return v === undefined ? v : JSON.parse(JSON.stringify(v).split(lid).join(rid)); }
  function relink(q, lid, rid){
    q.forEach(function(x){ if (x.file || x.clock) return; x.data = swapIds(x.data, lid, rid); x.want = swapIds(x.want, lid, rid); });
    return q;
  }
  // ---- clock taps made offline (0054): what the clock shows while they wait, and a tap's shape ----
  var CLOCK_ACTIONS = {"in": 1, out: 1, "switch": 1};
  function clockTap(t){
    return !!t && typeof t === "object" && CLOCK_ACTIONS[t.action] === 1 && typeof t.at === "string" && !isNaN(Date.parse(t.at))
      && (t.action === "out" || (typeof t.project === "string" && /^[A-Za-z0-9_.~:@+-]{1,200}$/.test(t.project)));
  }
  // state = {on, project, ref, since} as the server last said; the taps still waiting go on top, in order
  function clockState(state, q){
    var st = {on: !!(state && state.on), project: (state && state.project) || "", ref: (state && state.ref) || "", since: (state && state.since) || "", pending: 0};
    (q || []).forEach(function(x){
      var t = x && x.clock; if (!clockTap(t)) return;
      st.pending++;
      if (t.action === "out") { st.on = false; st.project = ""; st.ref = ""; st.since = ""; }
      else { st.on = true; st.project = t.name || t.project; st.ref = t.project; st.since = t.at; }
    });
    return st;
  }
  return {KEEP_MS: KEEP_MS, clockTap: clockTap, clockState: clockState, canon: canon, same: same, isList: isList, mergeList: mergeList, merge3: merge3, clash: clash, pick: pick,
    isMoney: isMoney, add: add, fresh: fresh, decide: decide, keepMine: keepMine, relink: relink, swapIds: swapIds};
})();
`;
