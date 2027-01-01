import { test, expect } from "vitest";
import {
	empty,
	parseData,
	record,
	csv,
	summarize,
	type Entry,
} from "./history";
const entry: Entry = {
	id: "a".repeat(64),
	site: "shop.example",
	date: 1,
	currency: "EUR",
	digits: 2,
	due: 8699,
	saved: 889,
	mode: "Deep",
	trials: 3,
	codes: ["PUBLIC"],
	confirmed: true,
};
test("deduplicates confirmed purchases and keeps currencies separate", () => {
	const data = record(record(empty(), entry), { ...entry, confirmed: false });
	expect(data.entries).toEqual([entry]);
	expect(
		summarize([
			...data.entries,
			{ ...entry, currency: "USD", confirmed: false },
		]),
	).toMatchObject([
		{ confirmed: "EUR 8.89", discovered: "EUR 0.00" },
		{ confirmed: "USD 0.00", discovered: "USD 8.89" },
	]);
});
test("only whitelisted fields survive a round trip", () => {
	const data = parseData({
		...empty(),
		token: "secret",
		entries: [{ ...entry, password: "secret" }, entry],
	});
	expect(JSON.stringify(data)).not.toContain("secret");
	expect(data.entries).toHaveLength(1);
	for (const patch of [
		{ date: NaN },
		{ currency: "XYZ" },
		{ due: -1 },
		{ digits: 3 },
		{ site: "https://example.com" },
		{ codes: ["=1+1"] },
		{ confirmed: 1 },
	])
		expect(() =>
			parseData({ ...data, entries: [{ ...entry, ...patch }] }),
		).toThrow();
	expect(csv({ ...data, entries: [{ ...entry, codes: ["=1+1"] }] })).toContain(
		"'=1+1",
	);
});
