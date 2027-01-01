# ScoutMyCart

**Scout more. Pay less.**

A desktop Manifest V3 extension for Brave and Chrome. Compare the final amount
due after discounts and shipping. No account, telemetry, affiliate redirects
or hosted backend. An optional [local companion](companion/README.md) supports
AI search or ranking with separate consent.

## Install and try it

1. Download the extension ZIP from [Releases](https://github.com/chrisbiba/ScoutMyCart/releases).
   Verify its SHA-256 against the published checksums and extract it to a permanent folder.
2. Open `brave://extensions` or `chrome://extensions`, enable **Developer mode**,
   choose **Load unpacked** and select the folder containing `manifest.json`.
3. Open ScoutMyCart, choose **Get started → Use manual access → Skip**, then
   **Open checkout demo**. Try **Quick**, reset the demo and try **Deep**.

The offline store starts at €95.88. Quick stops at €86.99. Deep keeps the
automatic offer and combines an item discount with free shipping for €80.09.
Demo scans stay out of purchase history.

## At checkout

Use the toolbar or Alt+Shift+S to check an HTTPS page. Automatic detection
requires a grant for that host. Reload the page after enabling it. Scans
only start on request. Enter personal codes locally or review **Sources**.
Quick checks up to ten distinct candidates. Deep compares up to 40 candidates
and combinations explicitly marked compatible. **Stop & Keep Best** lets
the active request settle before restoring and checking the best result.

**Coverage is limited.** Browser tests use synthetic Shopify-style, WooCommerce-style
and generic checkouts with explicit cart and revision IDs, settled-state signals,
ISO currency, delivery, active offers and dedicated coupon buttons. Most stores
do not expose all these signals. Platform branding alone cannot enable scanning.
Use the manual guidance when verification is unavailable. No live merchant
checkout has been tested. Always check existing offers and the final total
before ordering, especially after interruptions or a restoration warning.

**Dashboard** separates discovered savings and explicitly confirmed purchases
by currency. One record per store, cart and currency prevents repeat counting.
Keep exports private because they contain successful codes. Reset clears
extension data and optional permissions. Disconnect stored credentials
separately using the companion instructions.

## Development

Use Node 22.22+ and npm. Run `npm ci --ignore-scripts` and
`npx --no-install playwright install chromium`. Start `npm run dev` and load
`.output/chrome-mv3-dev` manually for hot reload.

Run `npm run lint && npm run typecheck && npm test && npm run build && npm run e2e`.
Vitest includes the six pricing integration cases. Playwright loads the built
MV3 folder in clean, sandboxed Chromium profiles. Store tests simulate a host
grant in a temporary copy. Use `npm run zip` to package the extension.
The production folder is `.output/chrome-mv3`. Provider tests use offline
fixtures and a loopback callback. Live accounts and billable searches have
not been tested.

## Offer sources

Local successes, personal codes and reviewed public offers are independent.
The initial catalog covers [NEW20 for eligible first orders](https://information.iherb.com/hc/en-us/articles/40675330600724-New-Customer-Discount-Information)
in the US and Canada and [WELCOME10 at Everloom](https://everloom.uk/) for first UK orders.
These are published offers with no live checkout validation.
Open Sources, enter the country code and review eligibility before including offers.

A merchant can opt in with `<link rel="scoutmycart" href="/.well-known/scoutmycart.json">`.
Only an explicit request loads this same-origin JSON feed, without credentials,
redirects or a referrer. It must set `allowCouponTesting` to true and provide an
`offers` array of at most 40 public entries with code, region (ISO country or
`*`), terms and a same-origin HTTPS source URL in `url`. Optional fields include
`expires` (ISO date), `stackable` and `group` (shipping, item or order).
This is a project-specific interface tested with synthetic data. No live feed
coverage is assumed.
