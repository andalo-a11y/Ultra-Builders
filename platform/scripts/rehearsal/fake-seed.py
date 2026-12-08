# Makes the made-up files for the nightly test copy (owner 2026-12-08: every record type carries real files, so the
# browser suites open photos, PDFs and Office files and fail on any broken one). Every value is invented.
#   python3 scripts/rehearsal/fake-seed.py        (rewrites fake-files/ and adds attachments to fake-export/)
# Files are named <32-hex id>.<ext>, the layout scripts/hub-sync.mjs uploads; ids are fixed (md5 of a label), so a rerun
# gives the same ids.
import hashlib, io, json, os, zipfile
from PIL import Image, ImageDraw

R = os.path.dirname(os.path.abspath(__file__))
FX, FF = R + "/fake-export/projects/103-granite-ridge", R + "/fake-files"
hid = lambda k: hashlib.md5(("rehearsal-seed-" + k).encode()).hexdigest()


def jpg(label, color):
    im = Image.new("RGB", (160, 120), color); d = ImageDraw.Draw(im)
    d.rectangle([10, 60, 150, 110], fill=(120, 90, 60)); d.polygon([(10, 60), (80, 15), (150, 60)], fill=(160, 40, 40))
    d.text((14, 92), label[:22], fill=(255, 255, 255)); b = io.BytesIO(); im.save(b, "JPEG", quality=80); return b.getvalue()


def pdf(text):
    s = f"BT /F1 14 Tf 40 740 Td ({text}) Tj ET".encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length %d >>\nstream\n" % len(s) + s + b"\nendstream", b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs): offs.append(len(out)); out += b"%d 0 obj\n" % (i + 1) + o + b"\nendobj\n"
    x = len(out); out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    return out + b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x)


def docx(text):
    b = io.BytesIO(); z = zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED)
    for n, t in [("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),
                 ("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'),
                 ("word/document.xml", f'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>')]:
        z.writestr(zipfile.ZipInfo(n, (2026, 12, 1, 0, 0, 0)), t)
    z.close(); return b.getvalue()


T = {"pdf": "application/pdf", "jpg": "image/jpeg", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document"}


def f(key, name, data, kind=None):
    i, ext = hid(key), name.rsplit(".", 1)[1]
    open(f"{FF}/{i}.{ext}", "wb").write(data)
    a = {"id": i, "url": "/_blob/" + i, "name": name, "contentType": T[ext], "size": len(data), "added": "2026-12-01", "by": "Olivia Owner"}
    if kind: a["kind"] = kind
    return a


def put(rel, data):
    p = f"{FX}/{rel}.json"; os.makedirs(os.path.dirname(p), exist_ok=True); json.dump(data, open(p, "w"))


def upd(rel, **kw):
    p = f"{FX}/{rel}.json"; d = json.load(open(p)); d.update(kw); json.dump(d, open(p, "w"))


for n in os.listdir(FF):
    if n != ".keep": os.remove(f"{FF}/{n}")
upd("invoices/inv1", attachments=[f("inv1", "example-lumber-1001.pdf", pdf("Example Lumber invoice 1001 (made up)"), "invoice")])
put("punch/p3", {"title": "Patch drywall by garage door (made up)", "status": "todo", "location": "Garage", "createdAt": "2026-12-01T16:00:00Z",
                  "attachments": [f("p2", "garage-status.jpg", jpg("Garage (made up)", (70, 110, 160)))]})
upd("phases/ph1", attachments=[f("ph1", "framing-schedule.pdf", pdf("Framing schedule (made up)"))])
upd("events/e1", attachments=[f("e1", "inspection-card.jpg", jpg("Inspection card", (90, 140, 90)))])
t1, t2 = f("ph-a", "IMG_0101.jpg", jpg("Front elevation", (60, 120, 180))), f("ph-b", "IMG_0102.jpg", jpg("Back deck", (150, 120, 70)))
put("photos/d20261201", {"date": "2026-12-01", "building": "Main house", "count": 2, "source": "web",
                         "thumbs": [{"f": t1["url"], "name": t1["name"], "by": "Fiona Field"}, {"f": t2["url"], "name": t2["name"], "by": "Fiona Field"}]})
put("documents/doc1", {"title": "Plan set A (made up)", "type": "plans", "discipline": "Architectural", "rev": "Rev 0", "status": "current", "date": "2026-11-20",
                       "attachments": [f("doc1", "plan-set-a.pdf", pdf("Plan set A - made up"))]})
put("changeOrders/co1", {"number": 1, "description": "Add window in mudroom (made up)", "status": "pending", "amount": 1850, "date": "2026-11-25",
                         "attachments": [f("co1", "co-1-proposal.docx", docx("Change order 1 proposal (made up)"))]})
put("draws/dr1", {"number": 1, "status": "draft", "requestedDate": "2026-11-30", "notes": "", "attachments": [f("dr1", "draw-1-backup.pdf", pdf("Draw 1 backup (made up)"))]})
put("estimates/est1", {"vendor": "Example Windows", "description": "Window package (made up)", "number": "Q-12", "type": "Quote", "amount": 9400, "date": "2026-11-10",
                       "status": "open", "attachments": [f("est1", "quote-q-12.pdf", pdf("Quote Q-12 (made up)"), "estimate")]})
put("closeout/cl1", {"title": "Roof warranty (made up)", "type": "warranty", "due": "2027-03-01", "done": False,
                     "attachments": [f("cl1", "warranty-roof.pdf", pdf("Roof warranty (made up)"))]})
put("rfis/rfi1", {"number": 1, "subject": "Header size at mudroom window (made up)", "question": "Confirm header size.", "status": "sent", "sentTo": "Example Architects",
                  "needBy": "2026-12-20", "attachments": [f("rfi1", "rfi-1-sketch.jpg", jpg("RFI 1 sketch", (180, 180, 180)))]})
print("\n".join(sorted(os.listdir(FF))))
