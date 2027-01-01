import { createRoot } from "react-dom/client";
import { useState } from "react";
import { applyOffer, invoice } from "../../src/demo";
import "../../src/base.css";
const euro = (amount: number) => `€${(amount / 100).toFixed(2)}`;
function Demo() {
	const [active, setActive] = useState(["PAIR"]);
	const [code, setCode] = useState("");
	const [busy, setBusy] = useState(false);
	const [status, setStatus] = useState("");
	const [revision, setRevision] = useState(0);
	const { shipping, subtotal, due } = invoice(active);
	function apply() {
		if (busy) return;
		setBusy(true);
		const next = applyOffer(active, code.trim().toUpperCase());
		setTimeout(() => {
			setStatus(next === active ? "Rejected" : "Accepted");
			setRevision((n) => n + 1);
			setTimeout(() => {
				setActive(next);
				setBusy(false);
				setCode("");
			}, 300);
		}, 150);
	}
	return (
		<section aria-busy={busy}>
			<p className="text-emerald-300">Offline demo · Alder Goods</p>
			<h1>Checkout</h1>
			<p className="my-4">Two trail packs · €152.72</p>
			<p>Offers · {active.join(" + ")}</p>
			<p>Subtotal · {euro(subtotal)}</p>
			<p>Delivery · {euro(shipping)}</p>
			<h2 className="my-4 text-2xl">
				Total <output>{euro(due)}</output>
			</h2>
			<div key={revision} className="flex flex-wrap gap-2">
				<input
					aria-label="Coupon"
					placeholder="Coupon"
					value={code}
					disabled={busy}
					onChange={(event) => setCode(event.target.value)}
				/>
				<button type="button" disabled={busy} onClick={apply}>
					Apply
				</button>
			</div>
			<p role="status">
				{status} {busy ? "Updating…" : ""}
			</p>
			<p className="my-4">
				Try EXTRA889, SAME889 or SHIPFREE. BIG30 replaces PAIR.
			</p>
			<button type="button" disabled={busy} onClick={() => location.reload()}>
				Reset demo
			</button>
		</section>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(<Demo />);
