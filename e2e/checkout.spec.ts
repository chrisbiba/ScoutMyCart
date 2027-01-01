declare const chrome: typeof browser;
import { test, expect, chromium } from "@playwright/test";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const layouts = [
	[
		"Shopify",
		'class="order-summary__sections"',
		'name="checkout[reduction_code]"',
		'class="field__input-btn"',
		'<div class="total-line--shipping"><span class="order-summary__emphasis">€6.90</span></div><b class="payment-due__price">€95.88</b>',
	],
	[
		"WooCommerce",
		'class="woocommerce-checkout"',
		'id="coupon_code"',
		'name="apply_coupon"',
		'<div class="shipping"><span class="amount">6,90 €</span></div><div class="order-total"><b class="amount">95,88 €</b></div>',
	],
	[
		"Generic",
		"data-checkout-summary",
		'name="coupon"',
		"data-apply-coupon",
		"<span data-shipping-total>€6.90</span><b data-final-total>€95.88</b>",
	],
] as const;
test("no mandatory host access", () => {
	const manifest = JSON.parse(
		readFileSync(
			join(
				process.env.SCOUT_EXTENSION ?? ".output/chrome-mv3",
				"manifest.json",
			),
			"utf8",
		),
	);
	expect(manifest.host_permissions ?? []).toEqual([]);
	expect(manifest.content_scripts ?? []).toEqual([]);
});
for (const [name, root, field, action, price] of layouts)
	test(name, async () => {
		const path = test.info().outputPath("extension");
		cpSync(process.env.SCOUT_EXTENSION ?? ".output/chrome-mv3", path, {
			recursive: true,
		});
		const file = join(path, "manifest.json");
		const manifest = JSON.parse(readFileSync(file, "utf8"));
		// Simulate one explicit grant without interacting with browser permission dialogs.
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
			await worker.evaluate(() =>
				chrome.scripting.registerContentScripts([
					{
						id: "fixture",
						matches: ["https://merchant.test/*"],
						js: ["/content-scripts/panel.js"],
					},
				]),
			);
			const page = await context.newPage();
			await page.setViewportSize({ width: 360, height: 600 });
			await page.route("https://merchant.test/**", (route) =>
				route.fulfill({
					contentType: "text/html; charset=utf-8",
					body: `<section ${root} data-cart-id="test" data-revision="1" data-currency="EUR" aria-busy="false"><input ${field}><button type="button" ${action}>Apply</button>${price}</section>
 <form><input autocomplete="cc-number"><button>Place order</button></form>
 <script>
 const form=document.querySelector('form')
 form.onsubmit=e=>{e.preventDefault();form.dataset.touched='yes'}
 form.onfocusin=()=>form.dataset.touched='yes'
 const summary=document.querySelector('section')
 summary.querySelector('button').onclick=()=>{
 localStorage.setItem('calls',String(1+Number(localStorage.getItem('calls'))))
 if(summary.querySelector('input').value!=='PUBLIC')return
 summary.setAttribute('aria-busy','true')
 summary.dataset.revision='2'
 setTimeout(()=>{
 summary.querySelector('b').textContent='86,99 €'
 summary.innerHTML+='<span data-active-offer="PUBLIC">PUBLIC</span>'
 summary.setAttribute('aria-busy','false')
 },300)}
 </script>`,
				}),
			);
			await page.goto("https://merchant.test/checkout");
			await expect(page.locator('body > div[tabindex="0"]')).toHaveCount(1);
			const panel = page.locator('body > div[tabindex="0"]');
			await expect(panel).toHaveCSS("position", "relative");
			expect(
				await panel.evaluate(
					(el) =>
						el.getBoundingClientRect().bottom <=
						(document.querySelector("section")?.getBoundingClientRect().top ??
							0),
				),
			).toBeTruthy();
			await page.addStyleTag({ content: "section,form{max-width:640px}" });
			await page.setViewportSize({ width: 1280, height: 800 });
			await expect(panel).toHaveCSS("position", "fixed");
			await page.setViewportSize({ width: 360, height: 600 });
			await expect(panel).toHaveCSS("position", "relative");
			await page.locator('body > div[tabindex="0"]').focus();
			for (const key of ["Tab", "Enter", "Enter", "Tab", "Tab"])
				await page.keyboard.press(key);
			await page.keyboard.type("PUBLIC");
			await page.keyboard.press("Tab");
			await page.keyboard.press("Enter");

			await panel.focus();
			await page.keyboard.press("Tab");
			await page.keyboard.press("Enter");
			const session = await context.newCDPSession(page);
			const accessibility = await session.send("Accessibility.getFullAXTree");
			expect(
				accessibility.nodes.some((n) => n.name?.value === "Expand · Scanning"),
			).toBeTruthy();
			if (name === "Generic") {
				const targets = await session.send("Target.getTargets");
				const sw = targets.targetInfos.find(
					(t) => t.type === "service_worker" && t.url === worker.url(),
				);
				if (!sw) throw Error("Missing extension worker");
				await session.send("Target.closeTarget", { targetId: sw.targetId });
			}
			await session.detach();
			await expect(page.locator("b")).toHaveText("86,99 €", { timeout: 10000 });
			expect(await page.evaluate(() => localStorage.getItem("calls"))).toBe(
				"1",
			);
			const dashboard = await context.newPage();
			await dashboard.goto(new URL("/dashboard.html", worker.url()).href);
			await expect(dashboard.getByText("Discovered · EUR 8.89")).toBeVisible({
				timeout: 8000,
			});
			await dashboard.getByText("Confirm purchase").click();
			await expect(
				dashboard.getByText("EUR 8.89", { exact: true }),
			).toBeVisible();
			expect(
				await page.locator("form").getAttribute("data-touched"),
			).toBeNull();
			if (name === "Generic") {
				await page.bringToFront();
				await page.reload();
				await expect(panel).toBeVisible();
				await panel.focus();
				for (const key of ["Tab", "Tab", "Tab"]) await page.keyboard.press(key);
				await page.keyboard.type("PUBLIC");
				await page.keyboard.press("Tab");
				await page.keyboard.press("Enter");
				await expect
					.poll(() => page.evaluate(() => localStorage.getItem("calls")), {
						timeout: 10000,
					})
					.toBe("2");
				await page.close();
				const fresh = await context.newPage();
				await fresh.route("https://merchant.test/**", (r) =>
					r.fulfill({ contentType: "text/html", body: "<p>New visit</p>" }),
				);
				await fresh.goto("https://merchant.test/checkout");
				expect(await fresh.evaluate(() => localStorage.getItem("calls"))).toBe(
					"2",
				);
			}
		} finally {
			await context.close();
		}
	});
