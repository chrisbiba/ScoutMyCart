import { useState, useRef } from "react";
import { scan, type Store, type Candidate, type Result } from "./engine";
export function Scanner({
	store,
	codes,
	cart,
	onBusy,
	onResult,
}: {
	store: Store;
	codes: Candidate[];
	cart: string;
	onResult?: (mode: "Quick" | "Deep", result: Result) => Promise<void>;
	onBusy: (busy: boolean) => void;
}) {
	const controller = useRef<AbortController | null>(null);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const [attempts, setAttempts] = useState<string[]>([]);
	const [result, setResult] = useState<Result>();
	async function start(mode: "Quick" | "Deep") {
		if (controller.current) return;
		controller.current = new AbortController();
		onBusy(true);
		setBusy(true);
		setResult(undefined);
		setAttempts([]);
		let count = 0;
		setMessage("Reading total…");
		const active = controller.current;
		const initial = location.href;
		let navigated = false;
		function leave() {
			navigated = true;
			active.abort();
		}
		window.addEventListener("pagehide", leave);
		const guarded: Store = {
			...store,
			async change(action, code, before) {
				if (navigated || location.href !== initial)
					throw Error("Navigation interrupted checkout");
				return store.change(action, code, before);
			},
		};
		const denied = (warning: string): Result => ({
			state: "uncertain",
			tried: [],
			warning,
		});
		const outcome = await navigator.locks
			.request("scoutmycart-scan", { ifAvailable: true }, async (lock) => {
				if (!lock)
					return denied(
						"A scan is running in another tab. Wait for it to finish.",
					);
				return scan(cart, guarded, {
					codes,
					mode,
					signal: active.signal,
					progress: (code, state) => {
						if (state === "Checking") count++;
						const row = `#${count} · ${code} · ${state}`;
						setMessage(row);
						if (state !== "Checking")
							setAttempts((previous) => [...previous, row]);
					},
				});
			})
			.catch(() => denied("Exclusive checkout access unavailable."));
		window.removeEventListener("pagehide", leave);
		setResult(outcome);
		try {
			await onResult?.(mode, outcome);
		} catch {
			setResult({ ...outcome, warning: "Local history could not be saved." });
		}
		setBusy(false);
		onBusy(false);
		controller.current = null;
	}
	const { base, final } = result ?? {};
	const format = (value: number) =>
		new Intl.NumberFormat("en-IE", {
			style: "currency",
			currency: base?.currency ?? "EUR",
		}).format(value / 10 ** (base?.digits ?? 2));
	return (
		<aside
			aria-label="ScoutMyCart"
			className="my-6 rounded-xl border border-neutral-600 p-4"
		>
			<strong>ScoutMyCart</strong>
			<div className="my-3 flex flex-wrap gap-2">
				{busy ? (
					<button
						type="button"
						onClick={() => {
							controller.current?.abort();
							setMessage("Settling checkout…");
						}}
					>
						Stop &amp; Keep Best
					</button>
				) : (
					<>
						<button type="button" onClick={() => start("Quick")}>
							Quick
						</button>
						<button type="button" onClick={() => start("Deep")}>
							Deep
						</button>
					</>
				)}
			</div>
			<div aria-live="polite">
				{busy
					? message
					: result && (
							<>
								<p>
									{result.warning ??
										{
											saved: "Best verified",
											stopped: "Stopped",
											empty: "No candidates",
											unchanged: "No savings",
											uncertain: "Check checkout",
										}[result.state]}{" "}
									· {result.tried.length} attempts
								</p>
								{base && final && (
									<p>
										{format(base.due)} → {format(final.due)} · Saved{" "}
										{format(base.due - final.due)}
									</p>
								)}
							</>
						)}
			</div>
			{!busy && result && attempts.length > 0 && (
				<details>
					<summary>Attempt details</summary>
					<ol>
						{attempts.map((row) => (
							<li key={row}>{row}</li>
						))}
					</ol>
				</details>
			)}
		</aside>
	);
}
