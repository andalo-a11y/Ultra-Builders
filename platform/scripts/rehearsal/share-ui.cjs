// Drives the share builder v2 screen (0022) for the rehearsal suites: one page per person or group, section switches,
// item choice, the "Who each item is for" panel, Save and Remove.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sec = (o, label) => o.locator(`section.sb2-sec[aria-label="${label}"]`);
async function newPage(o, label) {
  const btn = o.getByRole("button", { name: /Person or company/ });
  if (await btn.getAttribute("aria-expanded") !== "true") await btn.click();
  await o.getByLabel("New page for").selectOption({ label }); await sleep(800);
}
async function openPage(o, name) { await o.locator('[role=tablist] button', { hasText: name }).click(); await sleep(800); }
async function setOn(o, label, on = true) {
  const sw = o.getByLabel(`Share ${label}`);
  if ((await sw.isChecked()) !== on) await sw.click();
  await sleep(200);
}
async function mode(o, label, text) { await sec(o, label).locator(".chip-choice", { hasText: text }).click(); await sleep(200); }
async function pick(o, label, title) { await sec(o, label).locator(".share-pick label", { hasText: title }).locator("input").check(); await sleep(200); }
async function preview(o) { await sleep(2200); return o.locator("#sb2-preview").innerText(); }
async function save(o) { await o.locator(".sb2-summary").getByRole("button", { name: "Save" }).click(); await sleep(2200); }
async function remove(o) { await o.getByRole("button", { name: "Remove this page" }).click(); await o.getByRole("button", { name: "Press again to remove" }).click(); await sleep(2000); }
async function tag(o, section, titles, sharedWith, org = "") {
  const panel = o.locator('section[aria-label="Who each item is for"]');
  await panel.locator(".chip-choice", { hasText: section }).click(); await sleep(200);
  for (const t of titles) await panel.locator("label.row", { hasText: t }).locator("input").check();
  await panel.getByLabel("Sub company").selectOption(org);
  await panel.getByLabel("Shared with").selectOption(sharedWith);
  await panel.getByRole("button", { name: /^Apply to/ }).click(); await sleep(1500);
}
module.exports = { sec, newPage, openPage, setOn, mode, pick, preview, save, remove, tag };
