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
