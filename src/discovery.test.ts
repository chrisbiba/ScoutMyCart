import { test, expect, vi } from "vitest";
import {
	remembered,
	selection,
	acceptAssistant,
	bundled,
	parseOffers,
	candidates,
	merchantFeed,
} from "./discovery";
test("uses local sources independently and filters by region", () => {
	expect(bundled("www.iherb.com", "GR")).toEqual([]);
	expect(
		candidates(
			[{ code: "LOCAL" }],
			"local PERSONAL",
			bundled("www.iherb.com", "CA"),
		).map((c) => c.code),
	).toEqual(["LOCAL", "PERSONAL", "NEW20"]);
	expect(candidates([], "personal", [])).toEqual([{ code: "PERSONAL" }]);
});
test("only accepts scoped public offers", async () => {
	const origin = "https://shop.example";
	const valid = {
		code: "TEST",
		terms: "Public",
		url: `${origin}/terms`,
		region: "CA",
	};
	const offers = [
		valid,
		{ ...valid, url: "https://other.example" },
		{ ...valid, region: "US" },
		{ ...valid, expires: "2000-01-01" },
		{ ...valid, code: "<img>" },
	];
	expect(parseOffers(offers, "CA", origin, "Merchant feed")).toHaveLength(1);
	const mock = vi.spyOn(globalThis, "fetch");
	try {
		mock
			.mockResolvedValueOnce(Response.json({ offers }))
			.mockResolvedValueOnce(
				Response.json({ allowCouponTesting: true, offers }),
			)
			.mockResolvedValueOnce(new Response(null, { status: 429 }));
		await expect(merchantFeed(origin, "CA")).rejects.toThrow();
		expect(await merchantFeed(origin, "CA")).toHaveLength(1);
		await expect(merchantFeed(origin, "CA")).rejects.toThrow();
		expect(mock).toHaveBeenCalledWith(
			`${origin}/.well-known/scoutmycart.json`,
			expect.objectContaining({
				credentials: "omit",
				referrerPolicy: "no-referrer",
				redirect: "error",
			}),
		);
	} finally {
		mock.mockRestore();
	}
});
test("remembered codes retain current merchant combination rules", () => {
	const approved = parseOffers(
		[
			{
				code: "ITEM",
				region: "US",
				terms: "Can combine with shipping",
				group: "item",
				stackable: true,
				url: "https://shop.example/deals",
			},
		],
		"US",
		"https://shop.example",
		"Merchant feed",
	);
	expect(candidates([{ code: "ITEM" }], "item", approved)).toMatchObject([
		{ code: "ITEM", stackable: true, group: "item" },
	]);
});
test("ranks successful public or user codes by domain, region, recency and wins", () => {
	const row = {
		id: "a".repeat(64),
		site: "shop.example",
		region: "CA",
		date: 1,
		currency: "CAD",
		digits: 2,
		due: 100,
		saved: 20,
		mode: "Deep" as const,
		trials: 2,
		codes: ["A", "B"],
		confirmed: false,
	};
	const entries = [
		row,
		{ ...row, codes: ["B"] },
		{ ...row, date: 2, codes: ["C"] },
		{ ...row, region: "US", codes: ["D"] },
		{ ...row, site: "other.example", codes: ["E"] },
	];
	expect(remembered(entries, "shop.example", "CA").map((x) => x.code)).toEqual([
		"C",
		"B",
		"A",
	]);
	expect(bundled("everloom.uk", "GB")[0]?.code).toBe("WELCOME10");
	expect(bundled("everloom.uk", "DE")).toEqual([]);
});
test("discards delayed assistant replies after a country change or feed refresh", () => {
	const request = selection();
	const results = bundled("everloom.uk", "GB");
	const changed = selection(bundled("www.iherb.com", "CA"));
	expect(acceptAssistant(changed, request.offers, results, false)).toBe(
		changed,
	);
	const cleared = selection();
	expect(acceptAssistant(cleared, request.offers, results, false)).toBe(
		cleared,
	);
	const selected = { ...changed, eligible: true };
	expect(
		acceptAssistant(selected, changed.offers, changed.offers, true),
	).toEqual({
		offers: changed.offers,
		eligible: false,
		ranked: true,
	});
});
