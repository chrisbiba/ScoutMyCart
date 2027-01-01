import { resolve } from "node:path";
import { chromium, expect, test } from "@playwright/test";
test("keyboard theme selection persists across small views and reset clears it", async () => {
	const path = resolve(process.env.SCOUT_EXTENSION ?? ".output/chrome-mv3");
	const context = await chromium.launchPersistentContext("", {
		channel: "chromium",
		chromiumSandbox: true,
		viewport: { width: 320, height: 540 },
		reducedMotion: "reduce",
		args: [`--disable-extensions-except=${path}`, `--load-extension=${path}`],
	});
	try {
		const worker =
			context.serviceWorkers()[0] ??
			(await context.waitForEvent("serviceworker"));
		const page = await context.newPage();
		const visit = async (view: string) => {
			await page.goto(new URL(`/${view}.html`, worker.url()).href);
			await expect(page.locator("h1")).toBeVisible();
			await expect
				.poll(() => page.evaluate(() => document.documentElement.scrollWidth))
				.toBe(320);
		};
		await visit("popup");
		await page.keyboard.press("Tab");
		const toggle = page.getByRole("button", { name: "Toggle theme" });
		await expect(toggle).toBeFocused();
		expect(
			await toggle.evaluate((el) => getComputedStyle(el).transitionDuration),
		).toBe("0s");
		await page.keyboard.press("Enter");
		for (const view of ["popup", "demo", "dashboard"]) {
			await visit(view);
			await expect(page.locator("body")).toHaveClass("light");
		}
		const file = page.locator("input[type=file]");
		await file.setInputFiles({
			name: "invalid.json",
			mimeType: "application/json",
			buffer: Buffer.from('{"entries":[{}]}'),
		});
		await expect(page.getByText(/Invalid history/)).toBeVisible();
		await page.getByLabel("Store domain").fill("store.example");
		await page.getByText("Toggle exclusion").click();
		await expect(page.getByText("Remove store.example")).toBeVisible();
		await page.getByText("Reset", { exact: true }).click();
		await page.getByText(/Erase local history/).click();
		await expect(page.getByText(/Reset complete/)).toBeVisible();
		await visit("dashboard");
		await expect(page.getByText("Remove store.example")).toHaveCount(0);
		await visit("popup");
		await expect(page.locator("body")).not.toHaveClass("light");
	} finally {
		await context.close();
	}
});
