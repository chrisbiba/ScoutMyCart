import { expect, test } from "vitest";
import { applyOffer, invoice } from "./demo";
import { scan, type Snapshot, type Store, type Options } from "./engine";
function fixture(initial = ["PAIR"]) {
	let active = initial,
		revision = 1;
	const changes: string[] = [];
	const snapshot = (): Snapshot => ({
		cart: "A",
		currency: "EUR",
		digits: 2,
		offers: active,
		settled: true,
		revision: String(revision),
		...invoice(active),
	});
	const store: Store = {
		read: async () => snapshot(),
		delay: 0,
		canRestore: () => true,
		async change(action, code) {
			changes.push(`${action} ${code}`);
			active =
				action === "apply"
					? applyOffer(active, code)
					: active.filter((x) => x !== code);
			revision++;
			return snapshot();
		},
	};
	return { store, changes };
}
function options(input: string, mode: Options["mode"] = "Deep"): Options {
	return {
		mode,
		signal: new AbortController().signal,
		codes: input.split(" ").map((code) => ({
			code,
			group: code === "SHIPFREE" ? "delivery" : "item",
			stackable: true,
		})),
	};
}
test.each([
	["EXPIRED BIG30 EXTRA889 SAME889", 8699, ["PAIR", "EXTRA889"]],
	["EXPIRED EXTRA889 SAME889 SHIPFREE", 8009, ["PAIR", "EXTRA889", "SHIPFREE"]],
	["EXPIRED BIG30", 9588, ["PAIR"]],
	["EXPIRED", 9588, ["PAIR"]],
] as const)("restores the best after %s", async (input, due, offers) => {
	const result = await scan("demo", fixture().store, options(input));
	expect(result.final).toMatchObject({ due, offers });
});
test("keeps an existing personal discount", async () => {
	const { store, changes } = fixture(["PAIR", "MY889"]);
	const result = await scan(
		"demo",
		store,
		options("EXTRA889 EXTRA889 SAME889"),
	);
	expect(result.final).toMatchObject({ due: 8699, offers: ["PAIR", "MY889"] });
	expect(changes).not.toContain("remove MY889");
	expect(result.tried).toHaveLength(2);
});
test("quick shares one flight, deduplicates and stops on improvement", async () => {
	const { store } = fixture();
	const request = options("EXPIRED expired EXTRA889 SAME889 SHIPFREE", "Quick");
	const first = scan("demo", store, request);
	expect(scan("demo", store, request)).toBe(first);
	expect(await first).toMatchObject({
		state: "saved",
		tried: ["EXPIRED", "EXTRA889"],
		final: { due: 8699 },
	});
	expect(
		(
			await scan(
				"demo",
				fixture().store,
				options("a b c d e f g h i j EXTRA889", "Quick"),
			)
		).tried,
	).toHaveLength(10);
});
test("stop settles the ongoing action", async () => {
	const controller = new AbortController();
	const result = await scan("demo", fixture().store, {
		...options("EXTRA889 SAME889 SHIPFREE"),
		signal: controller.signal,
		progress: () => controller.abort(),
	});
	expect(result).toMatchObject({
		state: "stopped",
		tried: ["EXTRA889"],
		final: { due: 8699 },
	});
});
test.each([
	{ settled: false },
	{ cart: "B" },
	{ currency: "USD" },
	{ shipping: NaN },
	{ revision: "1" },
	{ blocked: "CAPTCHA" },
	{ blocked: "Rate limited" },
])("halts on %o", async (patch) => {
	const { store, changes } = fixture();
	const change = store.change;
	store.change = async (...args) => ({ ...(await change(...args)), ...patch });
	expect((await scan("demo", store, options("EXPIRED EXTRA889"))).state).toBe(
		"uncertain",
	);
	expect(changes).toHaveLength(1);
});
test("reports uncertain restoration and distinguishes empty lists", async () => {
	const { store } = fixture();
	expect((await scan("demo", store, options(""))).state).toBe("empty");
	store.canRestore = () => false;
	expect((await scan("demo", store, options("BIG30 EXTRA889"))).state).toBe(
		"uncertain",
	);
});

import { minor } from "./money";
test("reads exact minor units with an independent currency", () => {
	expect(minor("€95.88", "EUR", 2)).toBe(9588);
	expect(minor("95,88 €", "EUR", 2)).toBe(9588);
	expect(minor("$1,095.88", "USD", 2)).toBe(109588);
	expect(minor("¥450", "JPY", 0)).toBe(450);
	for (const raw of [
		"95.880",
		"95",
		"95,88 USD",
		"$95.88",
		"1.00.00",
		"-95.88",
		"",
	])
		expect(() => minor(raw, "EUR", 2)).toThrow();
	expect(() => minor("$1.99", "", 2)).toThrow();
});

test("never treats a previously rejected code as an owned discount", async () => {
	const { store, changes } = fixture();
	const change = store.change;
	store.change = async (...args) => {
		const next = await change(...args);
		return args[1] === "OTHER"
			? { ...next, offers: ["PAIR", "EXPIRED"] }
			: next;
	};
	expect(
		(await scan("unexpected", store, options("EXPIRED OTHER"))).state,
	).toBe("uncertain");
	expect(changes).toEqual(["apply EXPIRED", "apply OTHER"]);
});
