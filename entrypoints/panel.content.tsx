import { positionPanel } from "../src/placement";
import { Assistant } from "../src/Assistant";
import { makeEntry } from "../src/history";
import { loadData } from "../src/local";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Scanner } from "../src/Scanner";
import { checkout } from "../src/checkout";
import {
	bundled,
	remembered,
	merchantFeed,
	candidates,
	selection,
	acceptAssistant,
} from "../src/discovery";
export default defineContentScript({
	registration: "runtime",
	matches: [],
	main() {
		const scope = globalThis as typeof globalThis & { scoutLoaded?: boolean };
		if (scope.scoutLoaded) return;
		scope.scoutLoaded = true;
		let host: HTMLElement | undefined;
		async function open(manual: boolean) {
			if (host?.isConnected) {
				host.focus();
				return;
			}
			const data = await loadData();
			if (data.excluded.includes(location.hostname)) return;
			const prefs = await browser.storage.local.get("light");
			let supported = true;
			try {
				await checkout.read();
			} catch {
				supported = false;
			}
			if (!supported && !manual) return;
			if (host?.isConnected) return;
			const wrapper = document.createElement("div");
			host = wrapper;
			wrapper.tabIndex = 0;
			const shadow = wrapper.attachShadow({ mode: "closed" });
			const style = document.createElement("style");
			style.textContent = `
 section{font:15px/1.5 system-ui;color:#f5f5f5;background:#101010;border:1px solid #525252;border-radius:16px;padding:14px;max-width:min(310px,calc(100vw - 48px));margin:8px 8px 8px auto;overflow-wrap:anywhere;box-shadow:0 6px 24px #0003}
 .light{color:#151515;background:white}
 button,input{color:inherit;background:transparent;font:inherit;border:1px solid #777;border-radius:8px;padding:7px;margin:4px;max-width:90%}
 button{cursor:pointer}
 aside button{background:#34d399;color:#101010;font-weight:600}
 :focus-visible{outline:3px solid #60a5fa}
 header{display:flex;justify-content:space-between;align-items:center}
 `;
			shadow.append(style);
			const mount = document.createElement("div");
			shadow.append(mount);
			document.body.prepend(wrapper);
			positionPanel(wrapper);
			// biome-ignore lint/correctness/noComponentHookFactories: created once per isolated shadow root
			function Panel() {
				const [mini, setMini] = useState(false);
				const [busy, setBusy] = useState(false);
				const [text, setText] = useState("");
				const [region, setRegion] = useState("");
				const [choice, setChoice] = useState(() => selection());
				const { offers: publicOffers, eligible, ranked } = choice;
				const [status, setStatus] = useState("");

				const memory = remembered(data.entries, location.hostname, region);
				const official = bundled(location.hostname, region);
				const published = [...official, ...publicOffers];
				const codes = candidates(memory, text, eligible ? published : []);
				const available = document.querySelector(
					'link[rel="scoutmycart"][href="/.well-known/scoutmycart.json"]',
				);
				async function discover() {
					setStatus("Loading…");
					try {
						const found = await merchantFeed(location.origin, region);
						setChoice((existing) =>
							selection([
								...found,
								...existing.offers.filter((x) => x.source !== "Merchant feed"),
							]),
						);
						setStatus(
							found.length
								? "Merchant offers loaded"
								: "No published offers for this region",
						);
					} catch {
						setStatus("Merchant feed unavailable. Local codes still work.");
					}
				}
				return (
					<section className={prefs.light ? "light" : ""}>
						<header>
							<button
								type="button"
								aria-expanded={!mini}
								onClick={() => setMini(!mini)}
							>
								{mini ? "Expand" : "Minimize"} {busy ? "· Scanning" : ""}
							</button>
							<button
								type="button"
								disabled={busy}
								onClick={() => wrapper.remove()}
							>
								Close
							</button>
						</header>
						<div hidden={mini}>
							{supported ? (
								<>
									<label>
										Personal codes
										<input
											disabled={busy}
											value={text}
											onChange={(event) => setText(event.target.value)}
											placeholder="Separate with commas"
										/>
									</label>
									<Scanner
										store={checkout}
										codes={codes}
										cart={location.origin}
										onBusy={setBusy}
										onResult={async (mode, result) => {
											const item = await makeEntry(
												location.hostname,
												mode === "Deep" &&
													eligible &&
													(ranked ||
														publicOffers.some((o) => o.source === "Web search"))
													? "AI"
													: mode,
												result,
												region,
											);
											if (item)
												await browser.runtime.sendMessage({
													type: "save",
													item,
												});
										}}
									/>
								</>
							) : (
								<p>
									Unsupported checkout. Paste a code in the store’s coupon field
									yourself and compare the final price including delivery.
								</p>
							)}
							<details open={!supported || undefined}>
								<summary>Sources · {memory.length} local successes</summary>
								{memory.map((x) => (
									<p key={x.code}>
										{x.code} · {x.hits} successful carts ·{" "}
										{new Date(x.date).toLocaleDateString()}
									</p>
								))}
								<p>
									Up to 40 distinct candidates. Personal codes stay on this
									device and are tested only at this store.
								</p>
								<label>
									Country code{" "}
									<input
										disabled={busy || status === "Loading…"}
										maxLength={2}
										placeholder="US"
										value={region}
										onChange={(event) => {
											setRegion(
												event.target.value.toUpperCase().replace(/[^A-Z]/g, ""),
											);
											setChoice(selection());
											setStatus("");
										}}
									/>
								</label>
								{available && (
									<button
										type="button"
										disabled={busy || status === "Loading…"}
										onClick={discover}
									>
										Load public offers from this store
									</button>
								)}
								<p role="status">{status}</p>
								{!published.length && (
									<p>No bundled offers for this store and region.</p>
								)}
								{published.map((o) => (
									<p key={o.url + o.code}>
										<a
											style={{ color: "inherit" }}
											href={o.url}
											target="_blank"
											rel="noreferrer"
										>
											{o.source} · {o.date}
										</a>{" "}
										· {o.code} ({o.region}) {o.terms}
									</p>
								))}
								{supported && !!published.length && (
									<label>
										<input
											disabled={busy}
											type="checkbox"
											checked={eligible}
											onChange={(e) =>
												setChoice({ ...choice, eligible: e.target.checked })
											}
										/>
										Include these public offers. I meet the terms.
									</label>
								)}
								{supported && (
									<Assistant
										key={region}
										region={region}
										offers={publicOffers}
										disabled={busy}
										accept={(offers, ranking) =>
											setChoice((current) =>
												acceptAssistant(current, publicOffers, offers, ranking),
											)
										}
									/>
								)}
							</details>
						</div>
					</section>
				);
			}
			createRoot(mount).render(<Panel />);
			if (manual) wrapper.focus();
		}
		browser.runtime.onMessage.addListener((message) => {
			if (message?.type === "open")
				return open(true).then(() => host?.isConnected ?? false);
		});
		void open(false);
	},
});
