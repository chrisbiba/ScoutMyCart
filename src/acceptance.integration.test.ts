import { test, expect } from "vitest";
import { invoice, applyOffer } from "./demo";
import { candidates, parseOffers } from "./discovery";
import { scan, type Store } from "./engine";
import { makeEntry, record, empty, summarize } from "./history";

const examples = [
	{
		mode: "Quick",
		codes: "EXPIRED EXTRA889 SAME889 SHIPFREE",
		due: 8699,
		saving: 889,
		best: "EXTRA889",
	},
	{
		mode: "Deep",
		codes: "EXPIRED BIG30 EXTRA889 SAME889",
		due: 8699,
		saving: 889,
		best: "EXTRA889",
	},
	{
		mode: "Deep",
		codes: "EXPIRED EXTRA889 SAME889 SHIPFREE",
		due: 8009,
		saving: 1579,
		best: "EXTRA889 SHIPFREE",
	},
	{ mode: "Deep", codes: "EXPIRED BIG30", due: 9588, saving: 0, best: "" },
	{
		mode: "Deep",
		codes: "EXTRA889 SAME889 SHIPFREE",
		due: 8699,
		saving: 889,
		best: "EXTRA889",
		stop: true,
	},
	{
		mode: "Deep",
		codes: "EXTRA889 EXTRA889 SAME889",
		due: 8699,
		saving: 0,
		best: "",
		personal: true,
	},
] as const;
for (const scenario of examples)
	test(`${scenario.mode} • ${scenario.codes} → ${scenario.due}`, async () => {
		const initial = "personal" in scenario ? ["PAIR", "MY889"] : ["PAIR"];
		let active = initial,
			revision = 1;
		const controller = new AbortController();
		const store: Store = {
			delay: 0,
			canRestore: () => true,
			async read() {
				return {
					cart: "fixture",
					offers: [...active],
					currency: "EUR",
					digits: 2,
					settled: true,
					revision: String(revision),
					...invoice(active),
				};
			},
			async change(action, code) {
				const next =
					action === "apply"
						? applyOffer(active, code)
						: active.filter((x) => x !== code);
				await new Promise((resolve) => setTimeout(resolve, 3));
				active = next;
				revision++;
				return this.read();
			},
		};
		const origin = "https://shop.example";
		const list = parseOffers(
			scenario.codes
				.split(" ")
				.map((code) => ({
					code,
					url: `${origin}/terms`,
					region: "*",
					terms: "Synthetic promotion",
					stackable: true,
					group: code === "SHIPFREE" ? "shipping" : "item",
				})),
			"GB",
			origin,
			"Merchant feed",
		);
		const result = await scan("fixture", store, {
			mode: scenario.mode,
			signal: controller.signal,
			codes: candidates([], "", list),
			progress: (code, state) => {
				if ("stop" in scenario && state === "Improved" && code === "EXTRA889")
					controller.abort();
			},
		});
		expect(result.base?.due).toBe("personal" in scenario ? 8699 : 9588);
		if (scenario.mode === "Quick")
			expect(result.tried).toEqual(["EXPIRED", "EXTRA889"]);
		if ("stop" in scenario) {
			expect(result.state).toBe("stopped");
			expect(result.tried).toEqual(["EXTRA889"]);
		}
		expect(result.final?.due).toBe(scenario.due);
		expect(active).toEqual([
			...initial,
			...scenario.best.split(" ").filter(Boolean),
		]);
		expect(result.final).toEqual(await store.read());
		const item = await makeEntry("shop.example", scenario.mode, result);
		if (!item) throw Error("Missing local entry");
		expect(item.saved).toBe(scenario.saving);
		const confirmed = { ...item, confirmed: true };
		const history = record(record(empty(), confirmed), item);
		expect(history.entries).toHaveLength(1);
		expect(summarize(history.entries)[0]?.confirmed).toBe(
			`EUR ${(scenario.saving / 100).toFixed(2)}`,
		);
	});
