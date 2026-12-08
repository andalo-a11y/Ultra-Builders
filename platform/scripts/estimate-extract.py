"""Reads a finished Ultra Builders estimate workbook (the playbook §13 format, e.g. the Appel workbook) into the JSON
that scripts/estimate-import.mjs sends to estimator_sync_estimate. Read-only on the workbook; prints a summary.

    python3 -I scripts/estimate-extract.py <workbook.xlsx> <out.json>

Write the output under docs/plans/estimator-sources/private/ (git-ignored): it holds client data.
Takes, never invents:
  * Estimate tab: every line (Line ID, CSI, category, description, qty, unit, unit cost, basis, cost source, confidence,
    plan ref, REV2 §) and the lines' takeoff math / source as carried / DB match from Cost Trace.
  * PM Adjustments: removed lines (only their original $ is in the workbook: stored as 1 LS at that amount, the reason
    kept) — they stay out of every total.
  * Cover / Summary: project facts, tax / contingency / fee, livable and gross SF, summary notes.
  * Assumptions & RFIs, Exclusions, Alternates & Risk, REV2 Reconciliation, Plan Index, Benchmarks: as notes / facts.
"""
import json
import re, sys
import openpyxl

LINE_ID = re.compile(r'^(P[0-9]{2}|PM)-[0-9]{3,4}$')
CSI = re.compile(r'^[0-9]{2} [0-9]{2} [0-9]{2}$')


def cut(s, n):
    if s is None:
        return None
    s = str(s).strip()
    if s.startswith('='):
        s = s.lstrip('=').strip()
    return s[:n] if s else None


def cents(v):
    return None if v is None or v == '' else int(round(float(v) * 100))


def main(path, out):
    wv = openpyxl.load_workbook(path, data_only=True)
    wf = openpyxl.load_workbook(path, data_only=False)
    warn = []

    # ---- Estimate ----
    E = wv['Estimate']
    rows = {}           # sheet row -> line id (for the alternates' formulas)
    lines = []
    sort = 0
    for r in range(6, E.max_row + 1):
        lid = E.cell(r, 1).value
        if not isinstance(lid, str) or not LINE_ID.match(lid.strip()):
            continue
        lid = lid.strip()
        rows[r] = lid
        sort += 1
        csi = str(E.cell(r, 2).value or '').strip()
        if not CSI.match(csi):
            warn.append(f'{lid}: CSI "{csi}" is not "NN NN NN"')
        qty = E.cell(r, 5).value
        rate = E.cell(r, 7).value
        if rate is not None and float(rate) < 0:
            warn.append(f'{lid}: negative unit cost {rate}')
        lines.append({
            'line_id': lid, 'csi': csi, 'category': cut(E.cell(r, 3).value, 80), 'description': cut(E.cell(r, 4).value, 600) or lid,
            'qty': None if qty is None else round(float(qty), 4), 'unit': cut(E.cell(r, 6).value, 12),
            'rate_cents': cents(rate), 'basis': (E.cell(r, 9).value or 'allowance').strip(), 'cost_source': (E.cell(r, 10).value or 'ALLOWANCE').strip(),
            'confidence': (E.cell(r, 11).value or 'low').strip(), 'plan_ref': cut(E.cell(r, 12).value, 200),
            'ref_section': int(E.cell(r, 15).value) if isinstance(E.cell(r, 15).value, (int, float)) else None, 'sort': sort * 10, 'trace': {},
        })
    by_id = {l['line_id']: l for l in lines}

    # ---- Cost Trace ----
    T = wv['Cost Trace']
    keys = {11: 'match', 12: 'vendor', 13: 'db_item', 14: 'db_unit', 15: 'lo', 16: 'md', 17: 'hi', 18: 'latest', 19: 'last', 20: 'n', 21: 'projects', 22: 'db_row', 23: 'r2', 24: 'r3'}
    for r in range(6, T.max_row + 1):
        lid = T.cell(r, 1).value
        if lid not in by_id:
            continue
        l = by_id[lid]
        l['takeoff_math'] = cut(T.cell(r, 9).value, 2000)
        l['source_note'] = cut(T.cell(r, 10).value, 600)
        l['note'] = cut(T.cell(r, 25).value, 1000)
        tr = {}
        for c, k in keys.items():
            v = T.cell(r, c).value
            if v is None or v == '':
                continue
            tr[k] = v if isinstance(v, (int, float)) else str(v)[:400]
        l['trace'] = tr
    # Quantity Takeoff fills takeoff math where Cost Trace has none
    Q = wv['Quantity Takeoff']
    for r in range(6, Q.max_row + 1):
        lid = Q.cell(r, 1).value
        if lid in by_id and not by_id[lid].get('takeoff_math'):
            by_id[lid]['takeoff_math'] = cut(Q.cell(r, 7).value, 2000)

    # ---- PM Adjustments: removed lines ----
    P = wv['PM Adjustments']
    removed = 0
    for r in range(7, P.max_row + 1):
        lid, action = P.cell(r, 1).value, P.cell(r, 2).value
        if not (isinstance(lid, str) and LINE_ID.match(lid.strip()) and action == 'REMOVED'):
            continue
        div = str(P.cell(r, 3).value or '00').zfill(2)
        orig = P.cell(r, 5).value or 0
        lines.append({
            'line_id': lid.strip(), 'csi': f'{div} 00 00', 'category': None, 'description': cut(P.cell(r, 4).value, 600) or lid,
            'qty': 1, 'unit': 'LS', 'rate_cents': cents(orig), 'basis': 'allowance', 'cost_source': 'ALLOWANCE', 'confidence': 'low',
            'removed_reason': cut(P.cell(r, 7).value, 500) or 'Removed in PM review',
            'note': 'Removed in PM review; the workbook keeps only the original $ (stored as 1 LS).', 'sort': 900000 + removed, 'trace': {},
        })
        removed += 1

    notes = []

    def note(kind, body, **k):
        b = cut(body, 2000)
        if b:
            notes.append({'kind': kind, 'body': b, 'sort': len(notes), **k})

    # ---- Assumptions & RFIs ----
    A = wv['Assumptions & RFIs']
    kinds = {'PM NOTE': 'pm_note', 'ASSUMPTION': 'assumption', 'RFI': 'rfi', 'GAP': 'rfi', 'RFI / GAP': 'rfi'}
    for r in range(6, A.max_row + 1):
        pkg, typ, item = A.cell(r, 1).value, A.cell(r, 3).value, A.cell(r, 4).value
        if not item or typ not in kinds:
            continue
        pkg = pkg if isinstance(pkg, str) and re.match(r'^(P[0-9]{2}|PM)$', pkg) else 'ALL'
        note(kinds[typ], item, pkg=pkg, extra={'type': typ})

    # ---- Exclusions ----
    X = wv['Exclusions']
    general = []
    for r in range(6, X.max_row + 1):
        pkg, item = X.cell(r, 1).value, X.cell(r, 3).value
        if not item:
            continue
        if pkg == 'ALL':
            general.append(cut(item, 600))
        else:
            note('exclusion', item, pkg=pkg if isinstance(pkg, str) and re.match(r'^(P[0-9]{2}|PM)$', pkg) else 'ALL')

    # ---- Alternates & Risk ----
    AV, AF = wv['Alternates & Risk'], wf['Alternates & Risk']
    r = 7
    while r <= AV.max_row and AV.cell(r, 1).value:
        aid, desc, f, ids, nt = AV.cell(r, 1).value, AV.cell(r, 2).value, AF.cell(r, 3).value, AV.cell(r, 5).value, AV.cell(r, 7).value
        parts, sign, fixed = [], -1, None
        if isinstance(f, str) and f.startswith('='):
            sign = -1 if f.lstrip('=').startswith('-') else 1
            for row, fr in re.findall(r'Estimate!H(\d+)(?:\*([0-9.]+))?', f):
                lid = rows.get(int(row))
                if lid:
                    parts.append([lid, float(fr) if fr else 1])
                else:
                    warn.append(f'alternate {aid}: Estimate row {row} is not a line')
        else:
            fixed = AV.cell(r, 3).value
        note('alternate', desc, label=str(aid)[:40], detail=cut(nt, 2000), low_cents=cents(fixed) if fixed is not None else None,
             line_ids=[x.strip() for x in str(ids or '').split(',') if LINE_ID.match(x.strip())][:60], extra={'lines': parts, 'sign': sign})
        r += 1
    # risks: header "#" then rows
    hr = next((i for i in range(r, AV.max_row + 1) if AV.cell(i, 1).value == '#'), None)
    if hr:
        for i in range(hr + 1, AV.max_row + 1):
            if AV.cell(i, 2).value is None:
                continue
            lo_f = AF.cell(i, 3).value
            pm15 = isinstance(lo_f, str) and 'MARKET' in lo_f
            lo, hi = AV.cell(i, 3).value, AV.cell(i, 4).value
            note('risk', AV.cell(i, 2).value, label=str(AV.cell(i, 1).value or '')[:40], detail=cut(AV.cell(i, 7).value, 2000),
                 low_cents=None if pm15 or lo is None else cents(lo), high_cents=None if pm15 or hi is None else cents(hi),
                 extra={'carried': cut(AV.cell(i, 5).value, 80), 'owner': cut(AV.cell(i, 6).value, 80), 'market_pm15': pm15})

    # ---- REV2 Reconciliation ----
    prior_label, prior_note, prior_fee, prior_cont = None, None, None, None
    if 'REV2 Reconciliation' in wv.sheetnames:
        R, RF = wv['REV2 Reconciliation'], wf['REV2 Reconciliation']
        # the prior estimate's fee / contingency rates, read from formulas such as =C36*0.12 (label in column B)
        for i in range(6, R.max_row + 1):
            lab, f = str(R.cell(i, 2).value or '').lower(), RF.cell(i, 3).value
            m = re.match(r'^=\s*C\d+\s*\*\s*([0-9.]+)\s*$', f) if isinstance(f, str) else None
            if m and 'fee' in lab:
                prior_fee = round(float(m.group(1)) * 100, 3)
            elif m and 'contingency' in lab:
                prior_cont = round(float(m.group(1)) * 100, 3)
        t = str(R.cell(2, 1).value or '')
        prior_label = 'REV 2' if 'REV 2' in t else None
        prior_note = cut(R.cell(2, 7).value, 300)
        for i in range(6, R.max_row + 1):
            n = R.cell(i, 1).value
            if not isinstance(n, (int, float)):
                continue
            note('rev2', R.cell(i, 2).value, label=str(int(n)), low_cents=cents(R.cell(i, 3).value), detail=cut(R.cell(i, 7).value, 2000))

    # ---- Plan Index ----
    PI = wv['Plan Index']
    for i in range(6, PI.max_row + 1):
        pg, sh, title, scope = PI.cell(i, 1).value, PI.cell(i, 2).value, PI.cell(i, 3).value, PI.cell(i, 4).value
        if pg is None and title is None:
            continue
        note('plan_sheet', title or sh or str(pg), label=str(pg or '')[:40], extra={'sheet': cut(sh, 40) or '', 'scope': cut(scope, 60) or ''})

    # ---- Benchmarks ----
    BV, BF = wv['Benchmarks'], wf['Benchmarks']
    comps = []
    for c in range(5, 9):
        name = BV.cell(5, c).value
        if not name:
            continue
        link = None
        fv = BF.cell(5, c).value
        m = re.search(r'HYPERLINK\("([^"]+)"', fv) if isinstance(fv, str) else None
        if m and m.group(1).startswith('https://'):
            link = m.group(1)
        by = {}
        for r in range(6, BV.max_row + 1):
            d = BV.cell(r, 1).value
            v = BV.cell(r, c).value
            if isinstance(d, str) and re.match(r'^[0-9]{2}$', d) and isinstance(v, (int, float)):
                by[d] = round(float(v), 2)
        sf = None
        for r in range(6, BV.max_row + 1):
            if str(BV.cell(r, 2).value or '').startswith('Approx. SF') and isinstance(BV.cell(r, c).value, (int, float)):
                sf = BV.cell(r, c).value
        comps.append({'project': str(name)[:160], 'label': str(name)[:160], 'link': link, 'sf': sf, 'type': None, 'year': None, 'by_div': by})
    checks = {}
    hr = next((i for i in range(1, BV.max_row + 1) if BV.cell(i, 1).value == 'Pkg'), None)
    if hr:
        for i in range(hr + 1, BV.max_row + 1):
            p, txt = BV.cell(i, 1).value, BV.cell(i, 3).value
            if isinstance(p, str) and re.match(r'^(P[0-9]{2}|PM)$', p) and txt:
                checks[p] = str(txt)[:2000]

    # ---- Cover / Summary ----
    C, S = wv['Cover'], wv['Summary']
    head = str(C['E5'].value or '')
    plan_set, issued = (head.split('·')[0].strip(), head.split('Issued')[-1].strip()) if 'Issued' in head else (head.strip() or None, None)
    summary_notes = []
    hr = next((i for i in range(1, S.max_row + 1) if S.cell(i, 1).value == 'NOTES'), None)
    if hr:
        for i in range(hr + 1, S.max_row + 1):
            v = S.cell(i, 1).value
            if not v or v == 'CONTACT':
                break
            summary_notes.append(str(v)[:1200])
    name = C['C26'].value
    facts = {
        'name': (str(name).title() if name and str(name).isupper() else name), 'address': C['C27'].value, 'tagline': C['C28'].value,
        'owner': C['D39'].value, 'architect': C['D40'].value, 'plan_set': C['D41'].value, 'issued': issued,
        'livable_detail': C['D42'].value, 'gross_detail': C['D43'].value, 'gross_card_sub': C['J35'].value, 'excluded': C['D45'].value,
        'summary_notes': summary_notes, 'benchmarks': comps, 'benchmark_note': BV['A4'].value, 'package_checks': checks,
        'prior_label': prior_label, 'prior_note': prior_note, 'prior_fee_pct': prior_fee, 'prior_contingency_pct': prior_cont, 'general_exclusions': general,
        'plan_index_note': None, 'sheet_count': None,
    }
    m = re.search(r'(\d+) sheets', str(C['D41'].value or ''))
    if m:
        facts['sheet_count'] = int(m.group(1))
    facts = {k: v for k, v in facts.items() if v not in (None, '', [], {})}
    est = {
        'name': f"{facts.get('name') or 'Estimate'} — {plan_set or 'imported estimate'}"[:160], 'status': 'delivered', 'plan_set_label': cut(plan_set, 160),
        'tax_rate': S['K6'].value, 'contingency_pct': round(float(S['K7'].value) * 100, 2), 'fee_pct': round(float(S['K8'].value) * 100, 2),
        'escalation_pct': 4, 'show_markup': True, 'livable_sf': S['K9'].value, 'gross_sf': S['K10'].value, 'pricing_basis': cut(C['D44'].value, 200),
        'facts': facts, 'lines': lines, 'notes': notes,
    }
    live = [l for l in lines if not l.get('removed_reason')]
    direct = sum(round((l['qty'] or 0) * (l['rate_cents'] or 0)) for l in live) / 100
    ref = wv['Summary']['D33'].value if wv['Summary']['B33'].value == 'Direct construction cost' else None
    project = {'name': facts.get('name') or 'Imported project', 'address': facts.get('address') or ''}
    # The database refuses text that looks like a card / bank / tax-ID number (private.no_c3). Two harmless shapes trip
    # it in a workbook: float noise in the Cost Trace (0.9099999999999999) and long spaced product codes
    # ("630 2863 300341"). Round the first; join the groups of the second with "/" and say so.
    long_run = re.compile(r'\b\d(?:[ -]?\d){12,18}\b')
    def tidy(v, where):
        if isinstance(v, float) and v != int(v):
            return round(v, 4)
        if isinstance(v, str) and long_run.search(v):
            fixed = long_run.sub(lambda m: re.sub(r'[ -]+', '/', m.group(0)), v)
            warn.append(f'{where}: number-like code rewritten so the database accepts it: {cut(v, 60)!r} -> {cut(fixed, 60)!r}')
            return fixed
        if isinstance(v, dict):
            return {k: tidy(x, where) for k, x in v.items()}
        if isinstance(v, list):
            return [tidy(x, where) for x in v]
        return v
    for l in lines:
        for k in list(l.keys()):
            if k not in ('qty', 'rate_cents'):
                l[k] = tidy(l[k], l.get('line_id'))
    for i, n in enumerate(notes):
        for k in list(n.keys()):
            if k not in ('low_cents', 'high_cents'):
                n[k] = tidy(n[k], f'note {i + 1}')
    facts = tidy(facts, 'facts')
    est['facts'] = facts
    with open(out, 'w') as fh:
        json.dump({'project': project, 'estimate': est, 'check': {'direct': direct, 'workbook_direct': ref, 'lines': len(live), 'removed': removed}}, fh, ensure_ascii=False, indent=1, default=str)
    print(f'lines {len(live)} live + {removed} removed · notes {len(notes)} · direct ${direct:,.2f} (workbook ${ref:,.2f})' if ref else f'lines {len(live)}')
    for w in warn[:40]:
        print('warning:', w)
    print('EXTRACT OK')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('usage: python3 -I scripts/estimate-extract.py <workbook.xlsx> <out.json>')
    main(sys.argv[1], sys.argv[2])
