import type { Entry } from "./history";
import { normalize, type Candidate } from "./engine";
export type Offer = Candidate & {
	region: string;
	terms: string;
	url: string;
	date: string;
	source: "Merchant feed" | "Official store" | "Official help" | "Web search";
};
export function remembered(entries: Entry[], site: string, region: string) {
	const stats = new Map<string, { code: string; date: number; hits: number }>();
	for (const entry of entries) {
		if (
			entry.site !== site ||
			!entry.saved ||
			(entry.region && entry.region !== region)
		)
			continue;
		for (const code of new Set(entry.codes)) {
			if (
				(site === "everloom.uk" && code === "WELCOME10") ||
				(["www.iherb.com", "iherb.com", "ca.iherb.com"].includes(site) &&
					code === "NEW20")
			)
				continue;
			const item = stats.get(code);
			stats.set(code, {
				code,
				date: Math.max(entry.date, item?.date ?? 0),
				hits: (item?.hits ?? 0) + 1,
			});
		}
	}
	return [...stats.values()].sort((a, b) => b.date - a.date || b.hits - a.hits);
}
export function bundled(site: string, region: string): Offer[] {
	if (site === "everloom.uk" && region === "GB")
		return [
			{
				code: "WELCOME10",
				region,
				terms: "10% off a first order. One redemption per customer.",
				url: "https://everloom.uk/",
				date: "2027-01-01",
				source: "Official store",
			},
		];
	if (
		!["www.iherb.com", "iherb.com", "ca.iherb.com"].includes(site) ||
		!["US", "CA"].includes(region)
	)
		return [];
	return [
		{
			code: "NEW20",
			region,
			terms:
				"First order only. 20% off eligible items before tax and shipping. Exclusions apply.",
			url: "https://information.iherb.com/hc/en-us/articles/40675330600724-New-Customer-Discount-Information",
			date: "2027-01-01",
			source: "Official help",
		},
	];
}
export function candidates(
	memory: Candidate[],
	input: string,
	offers: Offer[],
) {
	const terms = new Map(
		offers.filter((x) => x.source === "Merchant feed").map((x) => [x.code, x]),
	);
	return normalize([
		...memory,
		...input.split(/[\s,]+/).map((code) => ({ code })),
		...offers,
	])
		.slice(0, 40)
		.map((candidate) => terms.get(candidate.code) ?? candidate);
}
export function parseOffers(
	raw: unknown,
	region: string,
	origin: string,
	source: Offer["source"],
): Offer[] {
	if (!Array.isArray(raw) || raw.length > 40)
		throw Error("Invalid public offer list");
	return raw.flatMap((o) => {
		if (
			!o ||
			typeof o.code !== "string" ||
			!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(o.code) ||
			!["*", region].includes(o.region) ||
			typeof o.terms !== "string" ||
			!o.terms.trim() ||
			o.terms.length > 300 ||
			typeof o.url !== "string" ||
			o.url.length > 500 ||
			!URL.canParse(o.url)
		)
			return [];
		const url = new URL(o.url);
		if (
			url.protocol !== "https:" ||
			url.origin !== origin ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			return [];
		if (o.expires && !(Date.parse(o.expires) > Date.now())) return [];
		const group = ["shipping", "item", "order"].includes(o.group)
			? o.group
			: undefined;
		return [
			{
				code: o.code,
				source,
				url: url.href,
				region: o.region,
				terms: o.terms,
				date: new Date().toISOString().slice(0, 10),
				group,
				stackable:
					source === "Merchant feed" && !!group && o.stackable === true,
			},
		];
	});
}
export async function merchantFeed(origin: string, region: string) {
	const response = await fetch(`${origin}/.well-known/scoutmycart.json`, {
		credentials: "omit",
		referrerPolicy: "no-referrer",
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.timeout(6000),
	});
	if (
		!response.ok ||
		!response.headers.get("content-type")?.startsWith("application/json")
	)
		throw Error("Feed unavailable");
	const reader = response.body?.getReader();
	if (!reader) throw Error("No response");
	const decoder = new TextDecoder();
	let size = 0,
		text = "";
	while (true) {
		const chunk = await reader.read();
		if (chunk.done) break;
		size += chunk.value.byteLength;
		if (size > 65536) {
			await reader.cancel();
			throw Error("Oversize feed");
		}
		text += decoder.decode(chunk.value, { stream: true });
	}
	const data = JSON.parse(text + decoder.decode());
	if (data.allowCouponTesting !== true) throw Error("No permission");
	return parseOffers(data.offers, region, origin, "Merchant feed");
}

export type Selection = { offers: Offer[]; ranked: boolean; eligible: boolean };
export function selection(offers: Offer[] = [], ranked = false): Selection {
	return { offers, ranked, eligible: false };
}

// Country changes and feed refreshes replace the list, even after a round trip.
export function acceptAssistant(
	current: Selection,
	requested: Offer[],
	offers: Offer[],
	ranking: boolean,
): Selection {
	if (current.offers !== requested) return current;
	return selection(offers, ranking || current.ranked);
}
