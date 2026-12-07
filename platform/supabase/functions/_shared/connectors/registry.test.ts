import { test } from "node:test";
import assert from "node:assert/strict";
import { health, missingCaps, pickConnection, type Connection } from "./registry.ts";
import { pkcePair, signState, verifyState } from "./oauth.ts";

const C = (o: Partial<Connection> & { id: string; provider: Connection["provider"] }): Connection => ({ grantedCaps: ["mail.read", "accounting.read", "files.read"], projectIds: [], isDefault: false,
  status: "ok", lastSuccessAt: "2026-12-07T06:00:00Z", lastErrorAt: null, lastError: null, lastUsedAt: "2026-12-07T06:00:00Z", connectedAt: "2026-11-01T00:00:00Z", ...o });

test("registry: healthy, granted, project-linked first; missing capability → setup offer", () => {
  const conns = [C({ id: "a", provider: "gmail", isDefault: true }), C({ id: "b", provider: "outlook", projectIds: ["p306"] }), C({ id: "c", provider: "dropbox", status: "needs_reauth" })];
  assert.equal(pickConnection(conns, "mail.read")!.id, "a");
  assert.equal(pickConnection(conns, "mail.read", "p306")!.id, "b");
  assert.equal(pickConnection(conns, "files.read"), null);
  assert.equal(pickConnection([C({ id: "x", provider: "gmail", grantedCaps: [] })], "mail.read"), null); // scope not granted
  assert.deepEqual(missingCaps(conns, ["calendar.read"])[0].offer, ["Google Calendar", "Outlook Calendar"]);
});

test("health in plain words, one key per problem", () => {
  const h = health(C({ id: "c", provider: "dropbox", status: "needs_reauth", lastErrorAt: "2026-12-03T10:00:00Z" }), "2026-12-07T06:00:00Z", "Plan imports");
  assert.equal(h.text, "Dropbox needs you to sign in again (disconnected Dec 3). Paused: Plan imports.");
  assert.equal(h.dot, "red");
  assert.equal(health(C({ id: "x", provider: "xero", lastUsedAt: "2026-10-10T00:00:00Z" }), "2026-12-07T00:00:00Z", "Bills").dot, "amber");
  assert.equal(health(C({ id: "g", provider: "gmail" }), "2026-12-07T08:00:00Z", "Bills").dot, "green");
});

test("OAuth state: signed, expiring, bound to user and provider; PKCE S256", async () => {
  const key = "k".repeat(40), now = Date.parse("2026-12-07T06:00:00Z");
  const { state } = await signState(key, { companyId: "co1", userId: "u1", provider: "qbo" }, now);
  assert.equal((await verifyState(key, state, { userId: "u1", provider: "qbo" }, now + 60_000)).ok, true);
  assert.deepEqual(await verifyState(key, state, { userId: "u1", provider: "qbo" }, now + 3_600_000), { ok: false, why: "expired" });
  assert.deepEqual(await verifyState(key, state, { userId: "u2", provider: "qbo" }, now), { ok: false, why: "different user" });
  assert.deepEqual(await verifyState("z".repeat(40), state, { userId: "u1", provider: "qbo" }, now), { ok: false, why: "bad signature" });
  const [body, sig] = state.split(".");
  const forged = Buffer.from(JSON.stringify({ c: "co2", u: "u1", p: "qbo", n: "x", exp: 9e9 })).toString("base64url");
  assert.deepEqual(await verifyState(key, `${forged}.${sig}`, { userId: "u1", provider: "qbo" }, now), { ok: false, why: "bad signature" });
  assert.equal((await verifyState(key, body, { userId: "u1", provider: "qbo" }, now)).ok, false);
  await assert.rejects(signState("short", { companyId: "c", userId: "u", provider: "p" }, now));
  const p = await pkcePair();
  assert.ok(p.verifier.length >= 43 && p.verifier.length <= 128);
  assert.equal(p.challenge, Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p.verifier))).toString("base64url"));
});
