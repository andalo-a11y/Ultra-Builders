# Plan: the "Clients" section of the staff menu (one-page map)

Status: **PLAN ONLY, for owner review (2026-12-09).** No code. The navigation redesign (`docs/plans/navigation.md`)
reserves a **Clients** group in the staff side menu; this page says what goes in it, what the client sees for each,
and the order to build. Evidence for the gaps: `reports/Missing features vs competitors.md` (daily logs, selections,
e-signatures rated High; client online payments Medium, "draws are lender-funded").

## What's in the Clients group (staff side) and what the client sees

| Menu entry | Staff use it to… | What the client sees in their portal | Status |
|---|---|---|---|
| **Client Portals** (`/portals`) | Make one portal per client / architect / sub, pick their screens and items, "Open as them" | Their own menu of the screens switched on | **Built** (`0024`) |
| **Share With Client** | Choose which items, photos and documents go to which person (share builder) | Only those items, with only the allowed details; no money unless a money screen is on (client only, never subs) | **Built** (`0022`, share builder v2) |
| **From Clients & Subs** | See photos, files, schedule notes and RFIs clients/subs sent in; file them on the right record | Their own uploads and notes, and a "Send files to the office" button | **Built** (`0013`, `0020`) |
| **Daily Logs** | All jobs' logs (Missing / Draft / Submitted / Signed off); write and publish **client updates** | An **Updates** screen: short updates with photos that the office approved and published. Never the internal log | **Plan:** `docs/plans/daily-logs.md` |
| **Selections** | Allowances, selection sheets, due-soon list, approvals, overage change-order drafts, order list | A **Selections** screen: allowance running total, options with prices, approve with a dated record | **Plan:** `docs/plans/client-selections.md` |
| *Client Payments* (later) | See which draws/invoices were paid online | A **Pay** button on an invoice | Later, see below |
| *Signatures (DocuSign)* (later) | "Send for signature" on a change order or proposal; see status | They sign in DocuSign, as today | Later, see below |

Messages stay in Main (clients are reached there too). Field staff and subs never see the Clients group (field get
only the no-price pieces inside the Field group).

## Build order (suggested)

1. **Daily logs** (internal log first, then client updates). Biggest gap; backs change orders and delay claims.
2. **Client selections.** High-end finish choices drive change orders; fits the portals already built.
3. **Client online payments** (later). Suggested approach: **no card or bank data in our app** (C3, decision 7).
   Use QuickBooks Online's own invoice payment link (QuickBooks Payments) and store only "paid online on <date>" from
   QuickBooks. Lower priority because most draws are lender-funded. Needs its own plan, DATA-MAP row and owner OK.
4. **DocuSign connection** (later, optional), below.

## DocuSign: keep it, and maybe connect it later

**Recommendation: keep DocuSign; do not build our own e-signature.** The owner uses DocuSign and is happy with it.
Our app is not allowed to store signatures (C3, DATA-MAP decision 7), and a homemade signature would need its own legal
and audit trail. In this app, client "approvals" (e.g. a selection) are a dated, signed-in click; anything that needs
a real signature (change orders, proposals, contracts) goes through DocuSign.

**Optional later connection** (already listed as planned, not connected, in DATA-MAP §7 / §8o):
- **"Send for signature"** on a change order or proposal (office only): the app sends the PDF and the signer's name
  and email to DocuSign through the **eSignature REST API**, creating an *envelope*
  ([Envelopes resource](https://developers.docusign.com/docs/esign-rest-api/reference/envelopes/envelopes)). The office
  still reviews before pressing the button; nothing is sent automatically.
- **Status in the app** (sent / delivered / signed / declined / voided): DocuSign calls our webhook through **Connect**
  (per envelope with `eventNotification`, or account-wide)
  ([DocuSign blog: add a Connect webhook to your envelopes](https://www.docusign.com/blog/developers/dsdev-common-api-tasks-add-a-connect-webhook-to-your-envelopes)).
  Every call is checked with **HMAC** signatures (`X-DocuSign-Signature-N` headers) so no one can fake a "signed"
  status ([Connect validation and security](https://developers.docusign.com/platform/webhooks/connect/validation-and-security/)).
  The existing `webhook_inbox` table (`0021`) is where such calls land.
- **Signed PDF filed to the project's Documents:** when signed, the app downloads the completed document (with the
  certificate of completion, "combined" download) and files it in the project's Plans & Documents, money-only if it
  is a change order ([Download envelope documents](https://developers.docusign.com/docs/esign-rest-api/how-to/download-envelope-documents/)).
  The change order's status then moves to **Approved** only after a person in the office confirms.

**What it would store** (new DATA-MAP rows needed): envelope id, status and status dates, which record it belongs to,
signer **name and email** (C2), who in the office sent it, and the signed PDF in `hub-files`. The PDF shows the
client's signature as part of the document; we would **not** extract or store the signature itself (owner decision
needed, since decision 7 lists signatures as C3: suggested to treat the signed PDF like the signed contracts already
filed). The DocuSign sign-in token stays server-side only (as for the other planned connections).

**What it needs first:** owner OK; the DATA-MAP rows (§7 DocuSign as a service that receives the document, signer
name and email; §8o connection row); a **DocuSign developer account** to build and test, then DocuSign's **Go-Live**
review to move the integration key to the company's paid account
([eSignature Go-Live](https://developers.docusign.com/docs/esign-rest-api/go-live)); a check that the company's
DocuSign plan includes API access (**Needs input**: the plan name). Estimated 2–3 days with tests, after selections.

## Questions for the owner (with suggested answers)

1. **Build order: daily logs → selections → (later) payments and DocuSign?** Suggested: yes.
2. **Keep DocuSign rather than building our own signing?** Suggested: yes.
3. **Online payments through QuickBooks' own pay link**, storing only "paid on <date>"? Suggested: yes, when it comes up.
4. **Signed PDFs from DocuSign filed in the project's Documents** (money-only for change orders)? Suggested: yes.
