export type Snapshot = {
	cart: string;
	currency: string;
	digits: number;
	due: number;
	shipping: number;
	offers: string[];
	settled: boolean;
	revision: string;
	blocked?: string;
};
export type Store = {
	read: () => Promise<Snapshot>;
	change: (
		action: "apply" | "remove",
		code: string,
		before: Snapshot,
	) => Promise<Snapshot>;
	canRestore: (code: string) => boolean;
	delay: number;
};
export type Candidate = { code: string; group?: string; stackable?: boolean };
export type Options = {
	mode: "Quick" | "Deep";
	codes: Candidate[];
	signal: AbortSignal;
	progress?: (code: string, message: string) => void;
};
export function normalize(codes: Candidate[]) {
	const seen = new Set<string>();
	return codes
		.map((c) => ({ ...c, code: c.code.trim().toUpperCase() }))
		.filter(({ code }) => {
			if (!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(code) || seen.has(code))
				return false;
			seen.add(code);
			return true;
		});
}
const includesAll = (a: string[], b: string[]) => b.every((x) => a.includes(x));
const equal = (a: string[], b: string[]) =>
	a.length === b.length && includesAll(a, b);
function verify(s: Snapshot, base: Snapshot) {
	if (s.blocked) throw Error(s.blocked);
	if (
		!s.settled ||
		!s.cart ||
		!s.revision ||
		s.cart !== base.cart ||
		s.currency !== base.currency ||
		s.digits !== base.digits ||
		!Intl.supportedValuesOf("currency").includes(s.currency) ||
		new Intl.NumberFormat("en", {
			style: "currency",
			currency: s.currency,
		}).resolvedOptions().maximumFractionDigits !== s.digits ||
		![s.due, s.shipping].every((n) => Number.isSafeInteger(n) && n >= 0) ||
		new Set(s.offers).size !== s.offers.length ||
		s.offers.some((x) => !x)
	)
		throw Error("Cart or price could not be verified");
	return s;
}
const flights = new Map<string, Promise<Result>>();
export type Result = {
	state: "empty" | "saved" | "unchanged" | "stopped" | "uncertain";
	tried: string[];
	base?: Snapshot;
	final?: Snapshot;
	warning?: string;
};
export function scan(key: string, store: Store, options: Options) {
	const pending = flights.get(key);
	if (pending) return pending;
	const run = execute(store, options).finally(() => flights.delete(key));
	flights.set(key, run);
	return run;
}
async function execute(
	store: Store,
	{ codes, mode, signal, progress }: Options,
): Promise<Result> {
	const tried: string[] = [];
	let base: Snapshot | undefined;
	try {
		const start = await store.read();
		base = verify(start, start);
		let current = start,
			best = start;
		const list = normalize(codes)
			.filter((c) => !start.offers.includes(c.code))
			.slice(0, mode === "Quick" ? 10 : undefined);
		if (!list.length) return { state: "empty", base, final: start, tried };
		const owned = new Set<string>();
		async function confirm(target: Snapshot) {
			const fresh = verify(await store.read(), start);
			if (
				fresh.revision !== current.revision ||
				fresh.due !== target.due ||
				fresh.shipping !== target.shipping ||
				!equal(fresh.offers, target.offers)
			)
				throw Error("Checkout changed unexpectedly");
			return fresh;
		}
		async function change(
			action: "remove" | "apply",
			code: string,
			trial = false,
		) {
			await new Promise((resolve) => setTimeout(resolve, store.delay));
			await confirm(current);
			if (trial && signal.aborted) return false;
			if (
				action === "remove" &&
				(!owned.has(code) || start.offers.includes(code))
			)
				throw Error("Unknown offer");
			if (trial) {
				tried.push(code);
				progress?.(code, "Checking");
			}
			const next = verify(await store.change(action, code, current), start);
			if (
				next.revision === current.revision ||
				next.offers.some(
					(x) =>
						!current.offers.includes(x) &&
						!start.offers.includes(x) &&
						!(action === "apply" && x === code),
				)
			)
				throw Error("Unrecognized checkout response");
			current = next;
			return true;
		}
		async function restore(target: Snapshot) {
			for (const code of current.offers) {
				if (!current.offers.includes(code)) continue;
				if (!target.offers.includes(code)) await change("remove", code);
			}
			for (const code of target.offers) {
				if (current.offers.includes(code)) continue;
				if (!store.canRestore(code)) throw Error("Original offer missing");
				await change("apply", code);
			}
			await confirm(target);
		}
		async function attempt(group: Candidate[]) {
			await restore(start);
			if (signal.aborted) return;
			for (const { code } of group) {
				owned.add(code);
				if (!(await change("apply", code, true))) return;
				if (!includesAll(current.offers, start.offers)) {
					progress?.(code, "Incompatible");
					await restore(start);
					return;
				}
				if (!current.offers.includes(code)) {
					progress?.(code, "Rejected");
					return;
				}
				if (current.due < best.due) {
					best = current;
					progress?.(code, "Improved");
				} else progress?.(code, "No improvement");
				if (signal.aborted) return;
			}
		}
		const eligible: Candidate[] = [];
		for (const c of list) {
			if (signal.aborted) break;
			await attempt([c]);
			if (mode === "Quick" && best !== start) break;
			if (c.stackable && c.group && current.offers.includes(c.code))
				eligible.push(c);
		}
		if (mode === "Deep") {
			async function combine(prefix: Candidate[], rest: Candidate[]) {
				for (const [index, c] of rest.entries()) {
					if (signal.aborted) return;
					if (prefix.some((x) => x.group === c.group)) continue;
					const next = [...prefix, c];
					if (next.length > 1) await attempt(next);
					await combine(next, rest.slice(index + 1));
				}
			}
			await combine([], eligible);
		}
		await restore(best);
		return {
			state: signal.aborted
				? "stopped"
				: best === start
					? "unchanged"
					: "saved",
			base,
			final: await confirm(best),
			tried,
		};
	} catch (error) {
		return {
			state: "uncertain",
			base,
			tried,
			warning:
				(error instanceof Error ? error.message : "Interrupted") +
				". Check offers and total manually before ordering.",
		};
	}
}
