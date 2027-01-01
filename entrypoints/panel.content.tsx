import { makeEntry } from "../src/history";
import { loadData } from "../src/local";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Scanner } from "../src/Scanner";
import { checkout } from "../src/checkout";
import { normalize } from "../src/engine";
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
			const memory = data.entries
				.filter((x) => x.site === location.hostname && x.saved > 0)
				.sort((a, b) => b.date - a.date)
				.flatMap((x) => x.codes.map((code) => ({ code })));
			if (host?.isConnected) return;
			const wrapper = document.createElement("div");
			host = wrapper;
			wrapper.tabIndex = 0;
			wrapper.style.cssText =
				"all:initial!important;display:block!important;position:relative!important;z-index:2147483647!important;";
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
			// biome-ignore lint/correctness/noComponentHookFactories: created once per isolated shadow root
			function Panel() {
				const [mini, setMini] = useState(false);
				const [busy, setBusy] = useState(false);
				const [text, setText] = useState("");
				const codes = normalize([
					...memory,
					...text.split(/[\s,]+/).map((code) => ({ code })),
				]);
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
												mode,
												result,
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
						</div>
					</section>
				);
			}
			createRoot(mount).render(<Panel />);
			if (manual) wrapper.focus();
		}
		browser.runtime.onMessage.addListener((message) => {
			if (message?.type === "open") void open(true);
		});
		void open(false);
	},
});
