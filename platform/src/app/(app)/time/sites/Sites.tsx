"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shortAddress } from "@/lib/short-address";
import { useToast } from "@/components/Toast";
import { getLocation } from "../TimeClock";
import { setSite } from "../actions";
import { useT } from "@/components/I18n";
import Select from "@/components/Select";

type Pin = { lat: number; lng: number; radius: number; at: string };
// "37.9375, -107.8123" (what Google Maps copies when you right-click a spot)
const parse = (s: string) => { const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/); return m ? { lat: +m[1], lng: +m[2] } : null; };

export default function Sites({ projects, pins }: { projects: { id: string; name: string; address: string }[]; pins: Record<string, Pin> }) {
  const router = useRouter();
  const toast = useToast();
  const tr = useT();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [radius, setRadius] = useState<Record<string, number>>({});
  const save = (id: string, lat: number, lng: number, source: "here" | "manual") => start(async () => {
    const r = await setSite(id, lat, lng, radius[id] ?? pins[id]?.radius ?? 300, source);
    if (!r.ok) { toast.show(r.error); return; }
    toast.show(tr("off.si.saved")); setTyped((t) => ({ ...t, [id]: "" })); router.refresh();
  });
  const here = (id: string) => start(async () => {
    const { loc, why } = await getLocation();
    if (!loc) { toast.show(why ?? tr("off.flag.no_location")); return; }
    if (loc.acc > 100) toast.show(tr("off.si.weak", { acc: loc.acc }));
    save(id, loc.lat, loc.lng, "here");
  });
  const missing = projects.filter((p) => !pins[p.id]).length;
  return (
    <>
      <div className="h-panel h-hello"><div style={{ flex: 1 }}><h1>{tr("off.si.title")}</h1>
        <p>{tr("off.si.intro")} {missing ? tr.n("off.si.missing", missing) : tr("off.si.all")}</p></div></div>
      <div className="h-panel">
        <p className="faint" style={{ marginBottom: 10 }}>{tr("off.si.how")}</p>
        <ul className="t-list">
          {projects.map((p) => {
            const pin = pins[p.id], t = typed[p.id] ?? "", ok = parse(t);
            return (
              <li key={p.id}>
                <div className="t-l1"><b>{p.name}</b><span className="t-sp" />{pin ? <span className="h-pill p-green">{tr("off.si.pinned", { m: pin.radius })}</span> : <span className="h-pill p-amber">{tr("off.si.noPin")}</span>}</div>
                <div className="faint">{shortAddress(p.address)}{pin && ` · ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`}</div>
                <div className="t-row">
                  <button className="btn sm" disabled={pending} onClick={() => here(p.id)}>{tr("off.si.here")}</button>
                  <input className="input t-coord" placeholder="37.93750, -107.81230" value={t} onChange={(e) => setTyped((x) => ({ ...x, [p.id]: e.target.value }))} aria-label={tr("off.si.coords", { name: p.name })} />
                  <Select className="t-rad" value={String(radius[p.id] ?? pin?.radius ?? 300)} onChange={(v) => setRadius((x) => ({ ...x, [p.id]: Number(v) }))} aria-label={tr("off.si.circle")}
                    options={[100, 200, 300, 500, 1000].map((m) => ({ value: String(m), label: tr("off.si.circleM", { m }) }))} />
                  <button className="btn sm primary" disabled={pending || !(ok || (pin && (radius[p.id] ?? pin.radius) !== pin.radius))}
                    onClick={() => ok ? save(p.id, ok.lat, ok.lng, "manual") : pin && save(p.id, pin.lat, pin.lng, "manual")}>{tr("off.save")}</button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
