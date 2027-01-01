import { expect, test } from "vitest";
import { applyOffer, invoice } from "./demo";
test("a replacement cannot double the discount", () => {
	let active = ["PAIR"];
	expect(invoice(active).due).toBe(9588);
	for (const [code, due] of [
		["BIG30", 11380],
		["PAIR", 9588],
		["EXTRA889", 8699],
		["SAME889", 8699],
		["SHIPFREE", 8009],
	] as const) {
		active = applyOffer(active, code);
		expect(invoice(active).due).toBe(due);
	}
});
