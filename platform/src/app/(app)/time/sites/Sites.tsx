"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/Toast";
import { getLocation } from "../TimeClock";
import { setSite } from "../actions";

type Pin = { lat: number; lng: number; radius: number; at: string };
// "37.9375, -107.8123" (what Google Maps copies when you right-click a spot)
const parse = (s: string) => { const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/); return m ? { lat: +m[1], lng: +m[2] } : null; };

export default function Sites({ projects, pins }: { projects: { id: string; name: string; address: string }[]; pins: Record<string, Pin> }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [radius, setRadius] = useState<Record<string, number>>({});
  const save = (id: string, lat: number, lng: number, source: "here" | "manual") => start(async () => {
    const r = await setSite(id, lat, lng, radius[id] ?? pins[id]?.radius ?? 300, source);
    if (!r.ok) { toast.show(r.error); return; }
    toast.show("Job pin saved"); setTyped((t) => ({ ...t, [id]: "" })); router.refresh();
  });
  const here = (id: string) => start(async () => {
    const { loc, why } = await getLocation();
    if (!loc) { toast.show(why ?? "No location"); return; }
    if (loc.acc > 100) toast.show(`Weak GPS (±${loc.acc} m). Saved anyway; set it again with a better signal if clock-ins show “Off site”.`);
    save(id, loc.lat, loc.lng, "here");
  });
  const missing = projects.filter((p) => !pins[p.id]).length;
  return (
    <>
      <div className="h-panel h-hello"><div style={{ flex: 1 }}><h1>Job pins</h1>
        <p>Where each job is. A clock-in farther than the circle is marked “Off site”. {missing ? `${missing} job${missing > 1 ? "s" : ""} without a pin: clock-ins there show “No job pin”.` : "Every job has a pin."}</p></div></div>
      <div className="h-panel">
        <p className="faint" style={{ marginBottom: 10 }}>Easiest: stand on the site and tap “I’m here”. Or in Google Maps right-click the spot, click the numbers to copy them, and paste.</p>
        <ul className="t-list">
          {projects.map((p) => {
            const pin = pins[p.id], t = typed[p.id] ?? "", ok = parse(t);
            return (
              <li key={p.id}>
                <div className="t-l1"><b>{p.name}</b><span className="t-sp" />{pin ? <span className="h-pill p-green">Pinned · {pin.radius} m</span> : <span className="h-pill p-amber">No pin</span>}</div>
                <div className="faint">{p.address.split(/[—(]/)[0]}{pin && ` · ${pin.lat.toFixed(5)}, ${pin.lng.toFixed(5)}`}</div>
                <div className="t-row">
                  <button className="btn sm" disabled={pending} onClick={() => here(p.id)}>I’m here</button>
                  <input className="input t-coord" placeholder="37.93750, -107.81230" value={t} onChange={(e) => setTyped((x) => ({ ...x, [p.id]: e.target.value }))} aria-label={`Coordinates for ${p.name}`} />
                  <select className="input t-rad" value={radius[p.id] ?? pin?.radius ?? 300} onChange={(e) => setRadius((x) => ({ ...x, [p.id]: Number(e.target.value) }))} aria-label="Circle size">
                    {[100, 200, 300, 500, 1000].map((m) => <option key={m} value={m}>{m} m circle</option>)}
                  </select>
                  <button className="btn sm primary" disabled={pending || !(ok || (pin && (radius[p.id] ?? pin.radius) !== pin.radius))}
                    onClick={() => ok ? save(p.id, ok.lat, ok.lng, "manual") : pin && save(p.id, pin.lat, pin.lng, "manual")}>Save</button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
