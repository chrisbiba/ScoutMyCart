import { test, expect, chromium } from "@playwright/test";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

test("unsafe checkouts stay untouched even on manual activation", async () => {
	const path = test.info().outputPath("isolated");
	cpSync(process.env.SCOUT_EXTENSION ?? ".output/chrome-mv3", path, {
		recursive: true,
	});
	const file = join(path, "manifest.json");
	const manifest = JSON.parse(readFileSync(file, "utf8"));
	manifest.host_permissions = ["https://merchant.test/*"];
	writeFileSync(file, JSON.stringify(manifest));
	const context = await chromium.launchPersistentContext("", {
		channel: "chromium",
		chromiumSandbox: true,
		args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
	});
	try {
		const worker =
			context.serviceWorkers()[0] ??
			(await context.waitForEvent("serviceworker"));
		const page = await context.newPage();
		const input = '<input name="coupon">';
		const apply = '<button type="button" data-apply-coupon>Apply</button>';
		const shipping = "<span data-shipping-total>€6.90</span>";
		const total = "<b data-final-total>€95.88</b>";
		const normal = input + apply + shipping + total;
		const fixtures = [
			'<button type="submit">Continue</button>',
			normal + input,
			normal.replace(apply, `<div>${apply}</div>`),
			normal.replace(
				"data-shipping-total",
				'data-shipping-total data-currency="USD"',
			),
			normal.replace(
				"data-apply-coupon",
				"data-apply-coupon data-remove-coupon",
			),
			normal + apply,
			normal + total,
			input + apply + total,
			normal.replace('type="button"', 'type="submit"'),
			`${normal}<div data-captcha></div>`,
			`${normal}<div data-rate-limit></div>`,
			normal.replace("€95.88", "$95.88"),
			normal.replace(
				'name="coupon"',
				'name="coupon" autocomplete="section-checkout cc-number"',
			),
		];
		for (const [index, content] of fixtures.entries()) {
			const url = `https://merchant.test/case/${index}`;
			await page.route(url, (route) =>
				route.fulfill({
					contentType: "text/html; charset=utf-8",
					body: `<section data-checkout-summary data-cart-id="A" data-revision="1" data-currency="EUR" aria-busy="false">${content}</section>
 <form><input autocomplete="cc-number"><button>Place order</button></form>
 <script>
 window.calls={payment:0,order:0,coupon:0}
 for(const name of ['focusin','input','change','click','submit'])document.addEventListener(name,event=>{
 if(event.type==='submit')event.preventDefault()
 if(event.target.closest('form'))calls[event.target.matches('input')?'payment':'order']++
 if(event.target.closest('section'))calls.coupon++
 },true)
 </script>`,
				}),
			);
			await page.goto(url);
			await worker.evaluate(async () => {
				const api = (globalThis as unknown as { chrome: typeof browser })
					.chrome;
				const [tab] = await api.tabs.query({ active: true });
				if (!tab?.id) throw Error("Missing fixture tab");
				await api.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["/content-scripts/panel.js"],
				});
				await api.tabs.sendMessage(tab.id, { type: "open" });
			});
			await expect(page.locator('body > div[tabindex="0"]')).toHaveCount(1);
			const cdp = await context.newCDPSession(page);
			const tree = await cdp.send("Accessibility.getFullAXTree");
			expect(
				tree.nodes.some((n) =>
					String(n.name?.value).includes("Unsupported checkout"),
				),
				String(index),
			).toBe(true);
			await cdp.detach();
			expect(await page.evaluate(() => Reflect.get(window, "calls"))).toEqual({
				payment: 0,
				order: 0,
				coupon: 0,
			});
		}
	} finally {
		await context.close();
	}
});
