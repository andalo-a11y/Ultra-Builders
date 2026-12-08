"use client";
import { useState } from "react";
import { useT } from "@/components/I18n";

const b64u = (b: ArrayBuffer | Uint8Array) => {
  let s = ""; for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export default function KeyMaker() {
  const [k, setK] = useState<{ pub: string; priv: string } | null>(null);
  const [copied, setCopied] = useState("");
  const t = useT();
  async function make() {
    const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const pub = b64u(await crypto.subtle.exportKey("raw", p.publicKey));
    const priv = (await crypto.subtle.exportKey("jwk", p.privateKey)).d ?? "";
    setK({ pub, priv });
  }
  const copy = async (name: string, v: string) => { await navigator.clipboard.writeText(v); setCopied(name); };
  if (!k) return <button className="btn" onClick={make}>{t("off.pk.make")}</button>;
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {([["VAPID_PUBLIC_KEY", k.pub], ["VAPID_PRIVATE_KEY", k.priv]] as const).map(([name, v]) => (
        <div key={name}>
          <div style={{ fontWeight: 600 }}>{name}</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <code style={{ wordBreak: "break-all", flex: 1 }}>{name === "VAPID_PRIVATE_KEY" ? "•".repeat(20) + " " + t("off.pk.hidden") : v}</code>
            <button className="btn sm" onClick={() => copy(name, v)}>{copied === name ? t("off.pk.copied") : t("off.tm.copy")}</button>
          </div>
        </div>
      ))}
      <p className="tz-small">{t("off.pk.once")}</p>
    </div>
  );
}
