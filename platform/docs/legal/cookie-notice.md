# SpecAbove Cookie and Browser Storage Notice

> **DRAFT — not legal advice — have a Colorado attorney review before publishing.**
> Built from `platform/DATA-MAP.md` §1 and §7 (as of 2026-12-07). If analytics or any non-essential cookie is ever
> added, it needs a DATA-MAP row first and a consent banner **before** it runs (playbook Phase 3).

**Last updated:** [DATE]

**Short version: SpecAbove uses only cookies and browser storage that the service needs to work. We do not use
analytics, advertising or tracking cookies, so there is nothing to opt out of.**

## Cookies we set

| Name | What it does | How long | Type |
|---|---|---|---|
| `sb-…-auth-token` | Keeps you signed in (a signed session token from our sign-in provider, Supabase) | Until you sign out or the session expires | Essential |
| `ub_company` [rename before launch] | Remembers which company you are working in, if you belong to more than one. Not readable by page scripts (httpOnly), sent only over HTTPS | 1 year, or until you change company | Essential |

## Other storage in your browser

| Key | What it does | How long |
|---|---|---|
| `ub:view:<project>` | Remembers your preferred view of each project (e.g. board or list) | Until you clear browser data |
| `ubp-order-…`, `ubp-hide-…`, `_lastproj` | Remembers how you arranged and hid boxes on the Project Hub | Until you clear browser data or press Reset |

These hold no personal information, but they are **not cleared when you sign out**. On a shared device, clear your
browser data after use. Files you open may be kept in your browser's private cache for up to 50 minutes so photos
don't reload on every screen; sign out and close the browser on a shared device.

## Third parties that see your browser *(no cookies set by us for them)*

- **Cloudflare Turnstile** *(when turned on)*: on the sign-in page only, Cloudflare checks browser signals to tell
  people from bots. See [Cloudflare's privacy policy](https://www.cloudflare.com/privacypolicy/).
- **Google Fonts**: when the Project Hub page loads its fonts, Google receives your IP address and browser type.
  [Remove this line once fonts are self-hosted.]

## Your choices

You can block or delete cookies in your browser settings, but you will not be able to stay signed in without the
session cookie.

DRAFT — review before sending
