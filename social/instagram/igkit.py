#!/usr/bin/env python3
"""UltraBuilders Instagram kit: renders 1080x1350 (4:5) carousel slides from a post spec.

    python3 igkit.py POST.json OUT_DIR

POST.json: {"slug": "...", "slides": [ {...}, ... ]}
Slide types
  cover : photo, kicker, title, pos (CSS object-position, optional)
  photo : photo, kicker, caption, pos (optional)
  text  : kicker, title, body (list of paragraphs, optional),
          rows (list of [label, value] or [label, value, "total"], optional), source (optional)
  close : line (optional), cta (optional)
Photos are paths relative to POST.json. Only real UltraBuilders photographs: nothing generated.
Palette and type are the website's (site.css tokens); no !important anywhere.
"""
import json, os, sys, html, base64, pathlib
from playwright.sync_api import sync_playwright

KIT = pathlib.Path(__file__).resolve().parent
W, H = 1080, 1350

def b64(p, mime):
    return f"data:{mime};base64," + base64.b64encode(open(p, 'rb').read()).decode()

CSS = """
@font-face{font-family:"Newsreader";src:url(%(news)s) format("truetype");font-weight:200 800}
@font-face{font-family:"Inter";src:url(%(inter)s) format("truetype");font-weight:100 900}
:root{--obsidian:#313130;--paper:#fafaf5;--bone:#f2efe6;--sandstone:#ebe4d6;--stone:#ded7cd;
  --charcoal:#3f2d26;--saddle:#b03d14;--saddle-ink:#8f3010;--taupe-ink:#736a65;--ink-2:rgba(49,49,48,.84);
  --serif:"Newsreader",Georgia,serif;--sans:"Inter",system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;overflow:hidden}
body{font-family:var(--sans);color:var(--obsidian);background:var(--paper);-webkit-font-smoothing:antialiased}
.s{position:relative;width:1080px;height:1350px;overflow:hidden}
.k{font:500 26px/1.2 var(--sans);letter-spacing:.16em;text-transform:uppercase;color:var(--saddle-ink)}
.pg{font:500 24px/1 var(--sans);color:var(--taupe-ink);font-variant-numeric:tabular-nums}
.logo{height:62px;width:auto;display:block}

/* cover: photograph above, title band below */
.cover{background:var(--bone)}
.cover .ph{position:absolute;left:0;top:0;width:1080px;height:930px}
.cover .ph img{width:100%%;height:100%%;object-fit:cover;display:block}
.cover .band{position:absolute;left:0;top:930px;width:1080px;height:420px;padding:54px 64px 0}
.cover h1{font:500 74px/1.04 var(--serif);letter-spacing:-.012em;color:var(--charcoal);margin-top:20px;text-wrap:balance}
.cover .foot{position:absolute;left:64px;right:64px;bottom:44px;display:flex;justify-content:space-between;align-items:flex-end}
.cover .sw{font:500 24px/1 var(--sans);color:var(--taupe-ink);letter-spacing:.04em}

/* photo: an inset plate, caption underneath */
.photo{background:var(--paper)}
.photo .ph{position:absolute;left:40px;top:40px;width:1000px;height:1080px;border-radius:16px;overflow:hidden}
.photo .ph img{width:100%%;height:100%%;object-fit:cover;display:block}
.photo .cap{position:absolute;left:64px;right:64px;top:1154px}
.photo .cap p{font:500 46px/1.12 var(--serif);color:var(--charcoal);margin-top:12px;letter-spacing:-.008em}
.photo .pg{position:absolute;right:64px;top:1158px}

/* text: bone ground, serif headline, hairline rows */
.text{background:var(--bone);padding:84px 72px 150px;display:flex;flex-direction:column;justify-content:center}
.text h2{font:500 72px/1.06 var(--serif);letter-spacing:-.012em;color:var(--charcoal);margin-top:22px;text-wrap:balance}
.text .body{margin-top:38px}
.text .body p{font:400 40px/1.4 var(--sans);color:var(--ink-2);margin-top:24px}
.text .rows{margin-top:40px;border-top:2px solid var(--stone)}
.text .row{display:flex;justify-content:space-between;align-items:baseline;gap:28px;padding:21px 0;border-bottom:2px solid var(--stone)}
.text .row .l{font:400 34px/1.25 var(--sans);color:var(--ink-2)}
.text .row .l small{display:block;font-size:24px;color:var(--taupe-ink);margin-top:5px}
.text .row .v{font:500 44px/1 var(--serif);color:var(--charcoal);font-variant-numeric:tabular-nums lining-nums;white-space:nowrap}
.text .row.total .l{font-weight:500;color:var(--obsidian)}
.text .row.total .v{font-size:56px;color:var(--saddle-ink)}
.text .foot{position:absolute;left:72px;right:72px;bottom:44px;display:flex;justify-content:space-between;align-items:flex-end;gap:32px}
.text .src{font:400 22px/1.35 var(--sans);color:var(--taupe-ink);max-width:700px}

/* close */
.close{background:var(--bone);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 90px}
.close .big{width:560px;height:auto}
.close .rule{width:96px;height:3px;background:var(--saddle);margin:52px 0 44px}
.close p{font:500 52px/1.14 var(--serif);color:var(--charcoal);text-wrap:balance}
.close .cta{font:500 28px/1.5 var(--sans);letter-spacing:.06em;color:var(--taupe-ink);margin-top:40px}
.close .k{margin-top:36px}
"""

def esc(s): return html.escape(s, quote=False)

def slide_html(sl, i, n, base, logo):
    t = sl['type']; pg = f'<span class="pg">{i} / {n}</span>'
    def img(p, pos):
        ext = os.path.splitext(p)[1].lower()
        mime = {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp'}[ext]
        st = f' style="object-position:{pos}"' if pos else ''
        return f'<img src="{b64(os.path.join(base, p), mime)}"{st} alt="">'
    if t == 'cover':
        return (f'<div class="s cover"><div class="ph">{img(sl["photo"], sl.get("pos"))}</div>'
                f'<div class="band"><div class="k">{esc(sl["kicker"])}</div><h1>{esc(sl["title"])}</h1></div>'
                f'<div class="foot"><img class="logo" src="{logo}" alt=""><span class="sw">Swipe &rarr;</span></div></div>')
    if t == 'photo':
        return (f'<div class="s photo"><div class="ph">{img(sl["photo"], sl.get("pos"))}</div>'
                f'<div class="cap"><div class="k">{esc(sl["kicker"])}</div><p>{esc(sl["caption"])}</p></div>{pg}</div>')
    if t == 'text':
        body = ''.join(f'<p>{esc(p)}</p>' for p in sl.get('body', []))
        rows = ''
        for r in sl.get('rows', []):
            lab = r[0].split('|'); sm = f'<small>{esc(lab[1])}</small>' if len(lab) > 1 else ''
            cls = ' total' if len(r) > 2 and r[2] == 'total' else ''
            rows += f'<div class="row{cls}"><span class="l">{esc(lab[0])}{sm}</span><span class="v">{esc(r[1])}</span></div>'
        src = f'<span class="src">{esc(sl["source"])}</span>' if sl.get('source') else f'<img class="logo" src="{logo}" alt="">'
        return (f'<div class="s text"><div class="k">{esc(sl["kicker"])}</div><h2>{esc(sl["title"])}</h2>'
                + (f'<div class="body">{body}</div>' if body else '') + (f'<div class="rows">{rows}</div>' if rows else '')
                + f'<div class="foot">{src}{pg}</div></div>')
    if t == 'close':
        return (f'<div class="s close"><img class="big" src="{logo}" alt=""><div class="rule"></div>'
                f'<p>{esc(sl.get("line", "Custom homes and remodels in Telluride and Mountain Village."))}</p>'
                f'<div class="cta">{esc(sl.get("cta", "ultrabuildersllc.com"))}</div>'
                f'<div class="k">Telluride &middot; Mountain Village</div></div>')
    raise SystemExit(f'unknown slide type {t}')

def main(spec_path, out_dir):
    spec = json.load(open(spec_path)); base = os.path.dirname(os.path.abspath(spec_path))
    os.makedirs(out_dir, exist_ok=True)
    css = CSS % dict(news=b64(KIT / 'fonts/newsreader-500-latin.ttf', 'font/ttf'), inter=b64(KIT / 'fonts/inter-500-latin.ttf', 'font/ttf'))
    logo = b64(KIT / 'logo.png', 'image/png'); n = len(spec['slides']); files = []
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={'width': W, 'height': H}, device_scale_factor=1)
        for i, sl in enumerate(spec['slides'], 1):
            pg.set_content(f'<!doctype html><meta charset="utf-8"><style>{css}</style>{slide_html(sl, i, n, base, logo)}')
            pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(120)
            over = pg.evaluate("""()=>{const s=document.querySelector('.s');const f=s.querySelector('.foot');
                const last=[...s.querySelectorAll('h1,h2,.body,.rows,.cap')].pop();
                if(!last) return 0; const lb=last.getBoundingClientRect().bottom; const lim=f?f.getBoundingClientRect().top-18:1350-36; return Math.round(lb-lim)}""")
            if over > 0: raise SystemExit(f'KIT-FAIL slide {i} ({sl["type"]}) overflows by {over}px: shorten the text')
            fn = os.path.join(out_dir, f'{spec["slug"]}-{i:02d}.jpg')
            pg.screenshot(path=fn, type='jpeg', quality=92); files.append(fn)
        b.close()
    print('KIT-OK', len(files), 'slides ->', out_dir)
    return files

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
