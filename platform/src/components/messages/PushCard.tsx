"use client";
// Message notifications on this device (0029): the same Web Push subscription the clock-out reminder uses (0010; guests
// may now subscribe too), plus the person's own lock-screen preview switch (owner answer 2026-12-09 #5: text shown by
// default, anyone can turn it off; stored in their preferences and read by the push sender).
import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useT } from "@/components/I18n";
import { saveMsgPrefs } from "@/app/actions";

const FN = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/clock-out-reminders`;   // GET: the public VAPID key
type State = "loading" | "off" | "on" | "denied" | "ios" | "none";
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
function device() {
  const u = navigator.userAgent;
  return `${/iPhone|iPad/.test(u) ? "iPhone" : /Android/.test(u) ? "Android" : /Mac/.test(u) ? "Mac" : /Windows/.test(u) ? "Windows" : "Device"}`;
}

export default function PushCard({ preview }: { preview: "on" | "off" }) {
  const t = useT();
  const [sb] = useState(supabaseBrowser);
  const [state, setState] = useState<State>("loading");
  const [prev, setPrev] = useState(preview);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(ios && !standalone ? "ios" : "none");
      if (Notification.permission === "denied") return setState("denied");
      const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
      setState(sub && Notification.permission === "granted" ? "on" : "off");
    })().catch(() => setState("off"));
  }, []);
  async function on() {
    setMsg("");
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const { publicKey } = await fetch(FN).then((r) => r.json()).catch(() => ({ publicKey: null }));
      if (!publicKey) return setMsg(t("msg.push.notReady"));
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" }); await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(publicKey) });
      const j = sub.toJSON();
      const { error } = await sb.rpc("push_subscribe", { p_endpoint: sub.endpoint, p_p256dh: j.keys?.p256dh ?? "", p_auth: j.keys?.auth ?? "", p_device: device() });
      if (error) { await sub.unsubscribe(); setMsg(t("msg.push.failed")); } else setState("on");
    } catch { setMsg(t("msg.push.failed")); }
  }
  async function off() {
    const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    if (sub) { await sb.rpc("push_unsubscribe", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
    setState("off");
  }
  async function togglePreview() {
    const v = prev === "on" ? "off" : "on"; setPrev(v);
    const r = await saveMsgPrefs({ msgPreview: v }); if (!r.ok) { setPrev(prev); setMsg(t("msg.push.failed")); }
  }
  return (
    <div className="mg-push">
      <b>{t("msg.push.title")}</b>
      <p className="faint">{state === "on" ? t("msg.push.on") : state === "denied" ? t("msg.push.denied") : state === "ios" ? t("msg.push.ios") : state === "none" ? t("msg.push.none") : t("msg.push.off")}</p>
      <div className="row wrap">
        {state === "off" && <button type="button" className="btn sm primary" onClick={on}>{t("msg.push.turnOn")}</button>}
        {state === "on" && <button type="button" className="btn sm" onClick={off}>{t("msg.push.turnOff")}</button>}
        <label className="mg-switch"><input type="checkbox" role="switch" checked={prev === "on"} onChange={togglePreview} /> {t("msg.push.preview")}</label>
      </div>
      {msg && <p className="mg-error" role="alert">{msg}</p>}
    </div>
  );
}
