export function applyOffer(active: string[], code: string) {
	if (code === "BIG30") return ["BIG30"];
	if (code === "PAIR") return ["PAIR"];
	if (code === "SHIPFREE") return [...new Set([...active, code])];
	if (
		["EXTRA889", "SAME889", "MY889"].includes(code) &&
		active.includes("PAIR")
	)
		return ["PAIR", code, ...active.filter((x) => x === "SHIPFREE")];
	return active;
}
export function invoice(active: string[]) {
	const shipping = active.includes("SHIPFREE") ? 0 : 690;
	const subtotal = active.includes("BIG30")
		? 10690
		: active.includes("PAIR")
			? 8898
			: 15272;
	const saving = active.some((x) =>
		["EXTRA889", "SAME889", "MY889"].includes(x),
	)
		? 889
		: 0;
	return { shipping, subtotal, due: subtotal + shipping - saving };
}
