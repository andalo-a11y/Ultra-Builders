"use client";
import { useEffect, useState } from "react";
import { pushOff, pushOn } from "./actions";

// Opt-in clock-out reminder for THIS device (migration 0010). Off until the person taps the button.
// At 5:30 pm, if they're still clocked in, the phone shows one reminder that opens the Time page.
const TXT = {
  en: {
    title: "Clock-out reminder", off: "Get a reminder on this phone at 5:30 pm if you’re still clocked in.", turnOn: "Turn on reminders",
    on: "On for this device. One reminder at 5:30 pm if you’re still clocked in.", turnOff: "Turn off",
    denied: "Notifications are blocked for this site. Allow them in your phone’s settings, then try again.",
    ios: "On iPhone: tap Share, then “Add to Home Screen”, open Ultra Builders from the Home Screen, and turn reminders on there.",
    none: "This browser can’t show reminders.", notReady: "Reminders aren’t set up yet. Try again later.", failed: "Couldn’t turn reminders on. Try again.",
  },
  es: {
    title: "Recordatorio de salida", off: "Recibe un aviso en este teléfono a las 5:30 pm si sigues marcado.", turnOn: "Activar recordatorios",
    on: "Activado en este teléfono. Un aviso a las 5:30 pm si sigues marcado.", turnOff: "Desactivar",
    denied: "Las notificaciones están bloqueadas para este sitio. Permítelas en la configuración del teléfono y vuelve a intentar.",
    ios: "En iPhone: toca Compartir, luego “Agregar a inicio”, abre Ultra Builders desde la pantalla de inicio y activa los recordatorios ahí.",
    none: "Este navegador no puede mostrar recordatorios.", notReady: "Los recordatorios todavía no están listos. Intenta más tarde.", failed: "No se pudo activar. Intenta otra vez.",
  },
};
type State = "loading" | "off" | "on" | "denied" | "ios" | "none";
const FN = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/clock-out-reminders`;

function device() {
  const u = navigator.userAgent;
  const os = /iPhone|iPad/.test(u) ? "iPhone" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Device";
  const br = /Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "";
  return `${os}${br ? " " + br : ""}`;
}
function keys(s: PushSubscription) {
  const j = s.toJSON();
  return { endpoint: s.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" };
}
function b64uBytes(s: string) {
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
}

export default function Reminders({ lang }: { lang: "en" | "es" }) {
  const t = TXT[lang];
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) { setState(ios && !standalone ? "ios" : "none"); return; }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        const r = await pushOn(keys(sub), device());   // keeps it fresh (unused devices are dropped after 60 days)
        setState(r.ok ? "on" : "off");
      } else setState("off");
    })().catch(() => setState("off"));
  }, []);

  async function turnOn() {
    setBusy(true); setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const { publicKey } = await fetch(FN).then((r) => r.json()).catch(() => ({ publicKey: null }));
      if (!publicKey) { setMsg(t.notReady); return; }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(publicKey) });
      const r = await pushOn(keys(sub), device());
      if (r.ok) setState("on"); else { await sub.unsubscribe(); setMsg(t.failed); }
    } catch { setMsg(t.failed); } finally { setBusy(false); }
  }
  async function turnOff() {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await pushOff(sub.endpoint); await sub.unsubscribe(); }
      setState("off");
    } catch { setMsg(t.failed); } finally { setBusy(false); }
  }

  if (state === "loading" || state === "none") return null;
  return (
    <div className="h-panel tz-card" style={{ marginTop: 12 }}>
      <div style={{ fontWeight: 600 }}>{t.title}</div>
      <p className="tz-small" style={{ margin: "6px 0 10px" }}>
        {state === "on" ? t.on : state === "denied" ? t.denied : state === "ios" ? t.ios : t.off}
      </p>
      {state === "off" && <button className="btn" disabled={busy} onClick={turnOn}>{t.turnOn}</button>}
      {state === "on" && <button className="btn ghost sm" disabled={busy} onClick={turnOff}>{t.turnOff}</button>}
      {msg && <p className="tz-small" role="alert" style={{ marginTop: 8 }}>{msg}</p>}
    </div>
  );
}
