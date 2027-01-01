import { resolve } from "node:path";
import { chromium, expect, test } from "@playwright/test";
test("loads MV3 and recalculates offline", async () => {
	const path = resolve(process.env.SCOUT_EXTENSION ?? ".output/chrome-mv3");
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
		await popup.close();
		await demo.getByText("Deep", { exact: true }).click();
		await demo.getByText("Stop & Keep Best").click();
		await expect(demo.getByText(/Stopped/)).toBeVisible();
		await expect(demo.locator("output")).toHaveText("€95.88");
		await demo.getByLabel("Coupon").fill("EXTRA889");
		await demo.getByText("Apply", { exact: true }).click();
		await expect(demo.locator("output")).toHaveText("€86.99");
		await demo.getByText("Reset demo").click();
		await demo.getByText("Deep", { exact: true }).click();
		const other = await context.newPage();
		await other.goto(demo.url());
		await other.getByText("Quick", { exact: true }).click();
		await expect(other.getByText(/another tab/)).toBeVisible();
		await expect(other.locator("output")).toHaveText("€95.88");
		await other.close();
		await expect(demo.getByText(/Best verified/)).toBeVisible({
			timeout: 20000,
		});
		await expect(demo.locator("output")).toHaveText("€80.09");
		await demo.getByText("Attempt details").click();
		await expect(demo.getByText(/BIG30 · Incompatible/)).toBeVisible();
		await expect(demo.getByText(/Saved €15.79/)).toBeVisible();
		const dashboard = await context.newPage();
		await dashboard.goto(new URL("/dashboard.html", worker.url()).href);
		await expect(dashboard.getByText(/No scans/)).toBeVisible();
		await dashboard.getByText("View More").click();
		await dashboard.getByLabel("Store domain").fill("shop.example");
		await dashboard.getByText("Toggle favorite").click();
		await expect(dashboard.getByText("Remove shop.example")).toBeVisible();
		await dashboard.reload();
		await expect(dashboard.getByText("Remove shop.example")).toBeVisible();
		await dashboard.getByText("Reset", { exact: true }).click();
		await dashboard.getByText(/Erase local history/).click();
		await expect(dashboard.getByText(/Reset complete/)).toBeVisible();
		await expect(dashboard.getByText("Remove shop.example")).toHaveCount(0);
		expect(requests).toEqual([]);
	} finally {
		await context.close();
	}
});
