# SpecAbove Subprocessors

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Built from `platform/DATA-MAP.md` §7 (as of 2026-12-07). A service may be added here only after it has a DATA-MAP
> row. "Status" is internal: remove that column before publishing, and publish only services that are live.

**Last updated:** [DATE]

These are the third parties that process Customer data for SpecAbove. We give at least [15] days' notice before
adding one (see the [DPA](data-processing-addendum.md) §6).

| Service | Purpose | Data it receives | Location | Their terms | Status (internal) |
|---|---|---|---|---|---|
| **Supabase, Inc.** (database, sign-in, file storage, server functions, scheduled jobs) | Hosts the service | All Customer data stored by SpecAbove; sign-in metadata (time, IP address, browser) | United States (US West) | [Supabase DPA](https://supabase.com/legal/dpa) | Chosen; account not created yet |
| **Netlify, Inc.** | Website hosting | Every page request: IP address, browser type, page addresses (which contain project and item ids); server logs | [Needs input] | [Netlify DPA](https://www.netlify.com/pdf/netlify-dpa.pdf) [confirm plan coverage] | Chosen; not set up yet |
| **Resend** | Sends sign-in codes and password-reset emails | Recipient email address, the 6-digit code, subject line. **No project, company or other personal data** | United States (us-east-1) | [Resend DPA](https://resend.com/legal/dpa) | Built; live with next deploy |
| **Anthropic, PBC** | AI assistant | The question, company assistant instructions, the user's name and role, records and file text the assistant reads, **with bank/routing/card/SSN/tax ID numbers masked**. Anthropic also runs the assistant's public web searches | United States [confirm] | [Commercial Terms](https://www.anthropic.com/legal/commercial-terms), [DPA](https://www.anthropic.com/legal/data-processing-addendum) — no training on customer content; see `anthropic-terms-summary.md` | Built; not turned on for users yet |
| **Cloudflare, Inc.** (Turnstile) | Bot check on the sign-in page | Sign-in page visitors' IP address, browser type and browser signals. **No email, name, password or code** | Global network | [Cloudflare DPA](https://www.cloudflare.com/en-us/dpa/) | Built; off until enabled at deploy |
| **Browser push services**: Apple, Google (Firebase Cloud Messaging), Mozilla, Microsoft (WNS) | Delivers opt-in clock-out reminders | An end-to-end encrypted message they cannot read, the device address, our public key; they learn that a message was sent to that device and when | Provider-run | Each browser maker's platform terms | Built; live when keys are set |
| **Google Fonts** | Fonts on the Project Hub page | Visitors' IP address and browser type when the page loads fonts | Google | [Google Fonts privacy FAQ](https://developers.google.com/fonts/faq/privacy) | Live with the hub; plan to self-host |

## Connected tools (your choice, not our subprocessors)

When your company connects Google, Microsoft 365, QuickBooks Online, Xero, Dropbox, Notion, an e-signature service,
or Slack/Teams, you have your own agreement with that provider; we read from it with your permission and send it only
our sign-in requests and queries (Slack/Teams receive the notices you choose). *(Not live yet.)*

## Not used

Analytics, advertising, error tracking, maps/geocoding and payment processing are **not used** today. If any is added
it will appear here first. [If a payment processor such as Stripe is added for billing, add it here.]

DRAFT — review before sending
