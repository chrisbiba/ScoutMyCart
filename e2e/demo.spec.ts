import { resolve } from "node:path";
import { chromium, expect, test } from "@playwright/test";
test("loads MV3 and recalculates offline", async () => {
	const path = resolve(".output/chrome-mv3");
	const context = await chromium.launchPersistentContext("", {
		channel: "chromium",
		chromiumSandbox: true,
		args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
	});
	try {
		const worker =
			context.serviceWorkers()[0] ??
			(await context.waitForEvent("serviceworker"));
		const popup = await context.newPage();
		const requests: string[] = [];
		await context.route(/^https?:/, (route) => {
			requests.push(route.request().url());
			return route.abort();
		});
		await popup.goto(new URL("/popup.html", worker.url()).href);
		for (const label of ["Get started", "Use manual access", "Skip"])
			await popup.getByText(label, { exact: true }).click();
		const opened = context.waitForEvent("page");
		await popup.getByText("Open checkout demo").click();
		const demo = await opened;
		await expect(demo.locator("output")).toHaveText("€95.88");
		await demo.getByLabel("Coupon").fill("EXTRA889");
		await demo.getByText("Apply", { exact: true }).click();
		await expect(demo.locator("output")).toHaveText("€86.99");
		await demo.getByText("Reset demo").click();
		await demo.getByText("Deep", { exact: true }).click();
		await expect(demo.getByText(/Best verified/)).toBeVisible({
			timeout: 20000,
		});
		await expect(demo.locator("output")).toHaveText("€80.09");
		await expect(demo.getByText(/Saved €15.79/)).toBeVisible();
		await popup.goto(new URL("/dashboard.html", worker.url()).href);
		await expect(popup.getByText(/No scans/)).toBeVisible();
		await popup.getByText("View More").click();
		await popup.getByLabel("Store domain").fill("shop.example");
		await popup.getByText("Toggle favorite").click();
		await expect(popup.getByText("Remove shop.example")).toBeVisible();
		await popup.reload();
		await expect(popup.getByText("Remove shop.example")).toBeVisible();
		await popup.getByText("Reset", { exact: true }).click();
		await popup.getByText(/Erase local history/).click();
		await expect(popup.getByText(/Reset complete/)).toBeVisible();
		await expect(popup.getByText("Remove shop.example")).toHaveCount(0);
		expect(requests).toEqual([]);
	} finally {
		await context.close();
	}
});
