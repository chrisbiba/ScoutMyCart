import { normalize, type Result } from "./engine";
export type Entry = {
	id: string;
	site: string;
	region?: string;
	date: number;
	currency: string;
	digits: number;
	due: number;
	saved: number;
	mode: "Quick" | "Deep" | "AI";
	trials: number;
	codes: string[];
	confirmed: boolean;
};
export type Data = {
	entries: Entry[];
	favorites: string[];
	excluded: string[];
};
export const empty = (): Data => ({ entries: [], favorites: [], excluded: [] });
export function domain(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length <= 253 &&
		/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)
	);
}
function invalid(): never {
	throw Error("Invalid ScoutMyCart history");
}
function sites(values: unknown) {
	if (!Array.isArray(values) || values.length > 1000 || !values.every(domain))
		return invalid();
	return Array.from(new Set(values));
}
function natural(value: number) {
	return Number.isSafeInteger(value) && value >= 0;
}
export function parseData(raw: unknown): Data {
	if (!raw || typeof raw !== "object") return invalid();
	const { entries, excluded, favorites } = raw as Data;
	if (!Array.isArray(entries) || entries.length > 5000) return invalid();
	const seen = new Set<string>();
	const clean: Entry[] = [];
	for (const item of entries) {
		if (!item || typeof item !== "object") return invalid();
		const {
			id,
			site,
			date,
			currency,
			digits,
			due,
			saved,
			mode,
			trials,
			codes,
			confirmed,
		} = item;
		if (
			typeof id !== "string" ||
			!/^[a-f0-9]{64}$/.test(id) ||
			!domain(site) ||
			(item.region !== undefined &&
				(typeof item.region !== "string" || !/^[A-Z]{2}$/.test(item.region))) ||
			!natural(date) ||
			date > Date.now() + 60000 ||
			!natural(due) ||
			!natural(saved) ||
			!natural(due + saved) ||
			!natural(trials) ||
			typeof confirmed !== "boolean" ||
			!["Quick", "Deep", "AI"].includes(mode) ||
			!Intl.supportedValuesOf("currency").includes(currency) ||
			new Intl.NumberFormat("en", {
				style: "currency",
				currency,
			}).resolvedOptions().maximumFractionDigits !== digits ||
			!Array.isArray(codes) ||
			codes.length > 20 ||
			codes.some(
				(code) =>
					typeof code !== "string" || !/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(code),
			)
		)
			return invalid();
		if (seen.has(id)) continue;
		seen.add(id);
		clean.push({
			...(item.region ? { region: item.region } : {}),
			id,
			site,
			date,
			currency,
			digits,
			due,
			saved,
			mode,
			trials,
			codes: [...codes],
			confirmed,
		});
	}
	return {
		entries: clean,
		favorites: sites(favorites),
		excluded: sites(excluded),
	};
}
export async function makeEntry(
	site: string,
	mode: Entry["mode"],
	result: Result,
	region?: string,
): Promise<Entry | undefined> {
	const { base, final, tried } = result;
	if (!domain(site) || !base || !final || !tried.length) return;
	const bytes = new TextEncoder().encode(
		JSON.stringify([site, base.cart, base.currency]),
	);
	const hash = await crypto.subtle.digest("SHA-256", bytes);
	const id = Array.from(new Uint8Array(hash), (n) =>
		n.toString(16).padStart(2, "0"),
	).join("");
	const codes = normalize(
		final.offers
			.filter((code) => !base.offers.includes(code))
			.map((code) => ({ code })),
	).map((c) => c.code);
	return {
		id,
		site,
		date: Date.now(),
		...(region?.length === 2 ? { region } : {}),
		mode,
		currency: base.currency,
		digits: base.digits,
		due: final.due,
		saved: base.due - final.due,
		trials: tried.length,
		codes,
		confirmed: false,
	};
}
export function record(data: Data, item: Entry) {
	const old = data.entries.find((x) => x.id === item.id);
	if (old?.confirmed || (old && old.saved >= item.saved)) return data;
	return parseData({
		...data,
		entries: [item, ...data.entries.filter((x) => x.id !== item.id)].slice(
			0,
			5000,
		),
	});
}
export function csv(data: Data) {
	const quoteCell = (s: string) =>
		`"${/^[\s=+@-]/.test(s) ? "'" : ""}${s.replaceAll('"', '""')}"`;
	return [
		"Date,Store,Currency,Exponent,Due minor,Saved minor,Confirmed,Mode,Attempts,Codes",
		...data.entries.map((x) =>
			[
				new Date(x.date).toISOString(),
				x.site,
				x.currency,
				x.digits,
				x.due,
				x.saved,
				x.confirmed,
				x.mode,
				x.trials,
				x.codes.join(" "),
			]
				.map((v) => quoteCell(String(v)))
				.join(","),
		),
	].join("\r\n");
}
export function summarize(entries: Entry[]) {
	return [...new Set(entries.map((x) => x.currency))].map((currency) => {
		const rows = entries.filter((x) => x.currency === currency);
		const sum = (list: Entry[]) =>
			list.reduce((total, x) => total + BigInt(x.saved), 0n);
		const digits = rows[0]?.digits ?? 2;
		const money = (n: bigint) => {
			const raw = n.toString().padStart(digits + 1, "0");
			return (
				currency +
				" " +
				(digits ? `${raw.slice(0, -digits)}.${raw.slice(-digits)}` : raw)
			);
		};
		const confirmed = rows.filter((x) => x.confirmed);
		return {
			currency,
			confirmed: money(sum(confirmed)),
			discovered: money(sum(rows.filter((x) => !x.confirmed))),
			best: money(BigInt(Math.max(...rows.map((x) => x.saved)))),
			average: money(sum(rows) / BigInt(rows.length)),
		};
	});
}
