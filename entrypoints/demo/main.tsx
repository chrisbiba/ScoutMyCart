import { createRoot } from "react-dom/client";
import { Scanner } from "../../src/Scanner";
import type { Store } from "../../src/engine";
import { useState, useRef, useEffect } from "react";
import { applyOffer, invoice } from "../../src/demo";
import "../../src/base.css";
const euro = (amount: number) => `€${(amount / 100).toFixed(2)}`;
function Demo() {
	useEffect(() => {
		void browser.storage.local
			.get("light")
			.then(({ light }) => document.body.classList.toggle("light", !!light));
	}, []);
	const [active, setActive] = useState(["PAIR"]);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState("");
	const [revision, setRevision] = useState(0);
	const { shipping, subtotal, due } = invoice(active);
	const [scanning, setScanning] = useState(false);
	const live = useRef({ active, revision: 0, settled: true });
	const store: Store = {
		delay: 150,
		canRestore: () => true,
		async read() {
			const { active, revision, settled } = live.current;
			return {
				cart: "packs-2",
				currency: "EUR",
				digits: 2,
				offers: active,
				revision: String(revision),
				settled,
				...invoice(active),
			};
		},
		async change(action, value, before) {
			const state = live.current;
			if (!state.settled || String(state.revision) !== before.revision)
				throw Error("Checkout is busy");
			state.settled = false;
			setBusy(true);
			const next =
				action === "apply"
					? applyOffer(state.active, value)
					: state.active.filter((x) => x !== value);
			await new Promise((resolve) => setTimeout(resolve, 150));
			setStatus(next === state.active ? "Rejected" : "Accepted");
			setRevision(++state.revision);
			await new Promise((resolve) => setTimeout(resolve, 300));
			state.active = next;
			state.settled = true;
			setActive(next);
			setBusy(false);
			setCode("");
			return this.read();
		},
	};
	async function apply() {
		if (!busy && !scanning)
			await store.change(
				"apply",
				code.trim().toUpperCase(),
				await store.read(),
			);
	}
	const codes = ["EXPIRED", "BIG30", "EXTRA889", "SAME889", "SHIPFREE"].map(
		(code) => ({
			code,
			stackable: true,
			group: code === "SHIPFREE" ? "shipping" : "item",
		}),
	);
	return (
		<section aria-busy={busy}>
			<p className="text-emerald-300">Offline demo · Alder Goods</p>
			<h1>Checkout</h1>
			<p className="my-4">Two trail packs · €152.72</p>
			<p>
				Automatic discount · {active.includes("PAIR") ? "−€63.74" : "Inactive"}
			</p>
			<p>Offers · {active.join(" + ")}</p>
			<p>Subtotal · {euro(subtotal)}</p>
			{subtotal + shipping > due && (
				<p>Coupon · −{euro(subtotal + shipping - due)}</p>
			)}
			<p>Delivery · {euro(shipping)}</p>
			<h2 className="my-4 text-2xl">
				Total <output>{euro(due)}</output>
			</h2>
			<Scanner store={store} codes={codes} cart="demo" onBusy={setScanning} />
			<div key={revision} className="flex flex-wrap gap-2">
				<input
					aria-label="Coupon"
					className="min-w-0 flex-1"
					placeholder="Coupon"
					value={code}
					disabled={busy || scanning}
					onChange={(event) => setCode(event.target.value)}
				/>
				<button type="button" disabled={busy || scanning} onClick={apply}>
					Apply
				</button>
			</div>
			<p role="status">
				{status} {busy ? "Updating…" : ""}
			</p>
			<p className="my-4">
				Try EXTRA889, SAME889 or SHIPFREE. BIG30 replaces PAIR.
			</p>
			<button
				type="button"
				disabled={busy || scanning}
				onClick={() => location.reload()}
			>
				Reset demo
			</button>
		</section>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<Demo />);
