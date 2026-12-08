# Made-up Project Hub data at LIVE SIZE, for speed measurements (perf.cjs). Every value is invented.
# The live Hub (owner, 2026-12-09) has about 1,800 records and 900 files across 12 projects; this writes the same
# amount on top of the nightly's fake-export (which the browser suites expect), into a separate folder:
#   python3 scripts/rehearsal/scale-seed.py <out dir>      → <out dir>/export, <out dir>/files
#   bash scripts/rehearsal/setup.sh <out dir>/export <out dir>/files <work dir>
# Photos come in the two sizes the live site has: 640 px Dropbox previews and full-size phone photos uploaded on the
# site (re-encoded up to 4000 px by src/lib/file-types.ts). Identical bytes are hard-linked under each id to save disk.
import hashlib, io, json, os, random, shutil, sys
from PIL import Image, ImageDraw, ImageFilter

R = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "scaled")
EX, FL = OUT + "/export", OUT + "/files"
shutil.rmtree(OUT, ignore_errors=True)
shutil.copytree(R + "/fake-export", EX)
shutil.copytree(R + "/fake-files", FL, ignore=shutil.ignore_patterns(".keep"))
rnd = random.Random(20261209)
hid = lambda k: hashlib.md5(("rehearsal-scale-" + k).encode()).hexdigest()


def photo(w, h, seed, q):
    r = random.Random(seed)
    im = Image.new("RGB", (w, h), (r.randint(90, 160), r.randint(110, 170), r.randint(140, 200)))
    d = ImageDraw.Draw(im)
    for _ in range(140):   # boards, sky, shadows: enough detail that JPEG sizes look like real site photos
        x, y = r.randint(0, w), r.randint(0, h)
        d.rectangle([x, y, x + r.randint(20, w // 4), y + r.randint(10, h // 5)], fill=(r.randint(40, 230), r.randint(40, 200), r.randint(30, 170)))
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    noise = Image.effect_noise((w, h), 38).convert("RGB")
    im = Image.blend(im, noise, 0.18)
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return b.getvalue()


BIG = [photo(4000, 3000, i, 85) for i in range(4)]     # a phone photo uploaded on the site (ubPrep: ≤ 4000 px, q 0.85)
SMALL = [photo(640, 480, 100 + i, 72) for i in range(6)]  # a Dropbox preview copied by the evening update
PDF = open(R + "/fake-files/" + next(n for n in os.listdir(R + "/fake-files") if n.endswith(".pdf")), "rb").read()
blobs = {}


def put_file(key, name, data, ctype):
    i = hid(key); ext = name.rsplit(".", 1)[1]
    k = hashlib.md5(data).hexdigest()
    p = f"{FL}/{i}.{ext}"
    if k in blobs: os.link(blobs[k], p)
    else: open(p, "wb").write(data); blobs[k] = p
    return {"id": i, "url": "/_blob/" + i, "name": name, "contentType": ctype, "size": len(data), "added": "2026-11-20", "by": "Olivia Owner"}


def put(rel, data):
    p = f"{EX}/{rel}.json"; os.makedirs(os.path.dirname(p), exist_ok=True); json.dump(data, open(p, "w"))


VENDORS = ["Example Lumber", "Sample Concrete", "Made-up Electric", "Pretend Plumbing", "Demo Drywall", "Fake Roofing", "Test Windows", "Mock HVAC"]
WORDS = "framing drywall trim paint outlet header joist window door flashing siding deck stair rail tile grout vanity fixture".split()
note = lambda n: " ".join(rnd.choice(WORDS) for _ in range(n)).capitalize() + " (made up)."
STREETS = ["Aspen", "Spruce", "Fir", "Columbine", "Elk", "Bear Creek", "Lupine", "Pine", "Cedar", "Willow", "Juniper"]
files = 0
records = 0
for pi, street in enumerate(STREETS):
    pid = f"{200 + pi * 7}-{street.lower().replace(' ', '-')}"
    put(f"projects/{pid}", {"name": f"{200 + pi * 7} {street} (made up)", "address": f"{pi + 3} Example Way, Telluride, CO 81435",
                            "lender": "Example Bank", "loanAmount": 900000 + pi * 25000, "team": [{"name": "Olivia Owner", "role": "PM"}]})
    records += 1
    base = f"projects/{pid}"
    for n in range(48):   # invoices (money), about half with a PDF
        a = [dict(put_file(f"{pid}-inv{n}", f"invoice-{n}.pdf", PDF, "application/pdf"), kind="invoice")] if n % 2 == 0 else []
        files += len(a)
        put(f"{base}/invoices/inv{n}", {"vendor": rnd.choice(VENDORS), "invoiceNo": str(5000 + n), "amount": f"{rnd.randint(200, 30000)}.00",
                                         "date": f"2026-{rnd.randint(1, 11):02d}-{rnd.randint(1, 28):02d}", "status": rnd.choice(["paid", "unpaid"]),
                                         "category": rnd.choice(["Framing", "Electrical", "Plumbing", "Finishes"]), "notes": note(18), "attachments": a})
        records += 1
    for coll, cnt, mk in [
        ("estimates", 8, lambda n: {"vendor": rnd.choice(VENDORS), "number": f"Q-{n}", "amount": rnd.randint(1000, 40000), "status": "open", "description": note(8)}),
        ("changeOrders", 8, lambda n: {"number": n + 1, "description": note(10), "status": rnd.choice(["pending", "approved"]), "amount": rnd.randint(300, 9000), "date": "2026-11-02"}),
        ("draws", 5, lambda n: {"number": n + 1, "status": rnd.choice(["draft", "submitted", "funded"]), "requestedDate": "2026-10-30", "notes": note(6)}),
        ("closeout", 6, lambda n: {"title": note(4), "type": "warranty", "due": "2027-03-01", "done": n % 3 == 0}),
        ("events", 14, lambda n: {"title": note(3), "date": f"2027-01-{n + 3:02d}", "notes": note(10)}),
        ("phases", 12, lambda n: {"name": note(2), "start": f"2026-{(n % 11) + 1:02d}-01", "end": f"2026-{(n % 11) + 1:02d}-20"}),
        ("documents", 14, lambda n: {"title": note(4), "type": "plans", "rev": f"Rev {n % 3}", "status": "current", "date": "2026-10-01"}),
        ("rfis", 5, lambda n: {"number": n + 1, "subject": note(5), "question": note(25), "status": "sent", "sentTo": "Example Architects", "needBy": "2026-12-20"}),
        ("punch", 22, lambda n: {"title": note(5), "status": rnd.choice(["todo", "doing", "done"]), "location": rnd.choice(["Garage", "Kitchen", "Bath 2", "Deck"]),
                                 "createdAt": "2026-11-15T16:00:00Z", "comments": [{"by": "Fiona Field", "text": note(12), "at": "2026-11-16T10:00:00Z"}]}),
    ]:
        for n in range(cnt):
            d = mk(n)
            if coll in ("documents", "estimates") or (coll == "punch" and n % 4 == 0):
                if coll == "punch": d["attachments"] = [put_file(f"{pid}-{coll}{n}", f"punch-{n}.jpg", SMALL[n % len(SMALL)], "image/jpeg")]
                else: d["attachments"] = [put_file(f"{pid}-{coll}{n}", f"{coll}-{n}.pdf", PDF, "application/pdf")]
                files += 1
            put(f"{base}/{coll}/{coll[:2]}{n}", d); records += 1
    for n in range(10):   # photo days: Dropbox previews plus a few full-size phone uploads
        thumbs = []
        for k in range(4):
            big = (n + k) % 4 == 0
            f = put_file(f"{pid}-ph{n}-{k}", f"IMG_{1000 + n * 10 + k}.jpg", (BIG if big else SMALL)[(n + k) % (4 if big else 6)], "image/jpeg")
            thumbs.append({"f": f["url"], "name": f["name"], "by": "Fiona Field"}); files += 1
        put(f"{base}/photos/d202611{n + 10:02d}", {"date": f"2026-11-{n + 10:02d}", "building": "Main house", "count": len(thumbs),
                                                    "source": "web" if n % 2 else "dropbox", "thumbs": thumbs}); records += 1
print(f"projects {len(STREETS) + 2}, records about {records}, files {files} ({len(os.listdir(FL))} on disk), out {OUT}")
