# ScoutMyCart

Scout more. Pay less.

A desktop extension in development for Brave and Chrome. It aims to compare coupon offers using the final checkout total, including shipping, while preserving existing discounts.

## Development

Use Node 22.22+ and npm. Run `npm ci --ignore-scripts` and
`npx --no-install playwright install chromium`. Start WXT with `npm run dev`.

Run `npm run lint && npm run typecheck && npm test && npm run build && npm run e2e`.
Load `.output/chrome-mv3` in Developer mode under Extensions, then open
ScoutMyCart and choose **Open checkout demo**. The fictional checkout runs
offline. Use `npm run zip` to package the extension.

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
