/** Require independent ISO metadata and an exact, unambiguous fractional part. */
export function minor(raw: string, currency: string, digits: number) {
	const invalid = () => {
		throw Error("Ambiguous checkout amount");
	};
	if (
		!Intl.supportedValuesOf("currency").includes(currency) ||
		new Intl.NumberFormat("en", {
			style: "currency",
			currency,
		}).resolvedOptions().maximumFractionDigits !== digits
	)
		return invalid();
	const symbol = (
		{ EUR: "€", USD: "$", GBP: "£", JPY: "¥", CAD: "$", AUD: "$" } as Record<
			string,
			string
		>
	)[currency];
	let value = raw.trim();
	for (const token of [currency, symbol]) {
		if (!token) continue;
		if (value.startsWith(token)) {
			value = value.slice(token.length).trim();
			break;
		}
		if (value.endsWith(token)) {
			value = value.slice(0, -token.length).trim();
			break;
		}
	}
	const fraction = digits ? value.slice(-digits) : "";
	const decimal = digits ? value.at(-digits - 1) : "";
	const integer = digits ? value.slice(0, -digits - 1) : value;
	if (
		digits &&
		(!decimal || ![".", ","].includes(decimal) || !/^\d+$/.test(fraction))
	)
		return invalid();
	if (
		!/^\d+$/.test(integer) &&
		(!digits ||
			!/^\d{1,3}([., \u00a0\u202f])\d{3}(?:\1\d{3})*$/.test(integer) ||
			integer.includes(decimal ?? ""))
	)
		return invalid();
	const amount = Number(integer.replace(/\D/g, "") + fraction);
	if (!Number.isSafeInteger(amount)) return invalid();
	return amount;
}
