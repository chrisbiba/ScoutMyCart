import { createRoot } from "react-dom/client";
import { useState } from "react";
import { ShoppingCart, Check, Moon, Sun } from "lucide-react";
import "../../src/base.css";
async function init() {
	const prefs = await browser.storage.local.get(["ready", "light"]);
	const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
	const site = tab?.url?.startsWith("https://")
		? new URL(tab.url).hostname
		: "";
	const origin = `https://${site}/*`;
	const id = `detect-${site}`;
	const auto =
		!!site &&
		(await browser.scripting.getRegisteredContentScripts({ ids: [id] }))
			.length > 0;
	// biome-ignore lint/correctness/noComponentHookFactories: initialized once after tab resolution
	function Popup() {
		const [step, setStep] = useState(prefs.ready ? 3 : 0);
		const [light, setLight] = useState(!!prefs.light);
		const [enabled, setEnabled] = useState(auto);
		const [notice, setNotice] = useState("");
		document.body.classList.toggle("light", light);
		async function toggle() {
			try {
				if (enabled) {
					await browser.scripting.unregisterContentScripts({ ids: [id] });
					await browser.permissions.remove({ origins: [origin] });
				} else {
					if (!(await browser.permissions.request({ origins: [origin] }))) {
						setNotice("Permission declined. Manual access is available.");
						return;
					}
					await browser.scripting.registerContentScripts([
						{
							id,
							matches: [origin],
							js: ["/content-scripts/panel.js"],
							runAt: "document_idle",
						},
					]);
				}
				setEnabled(!enabled);
				setNotice("");
				if (step === 1) setStep(2);
			} catch {
				setNotice("Site access unavailable. Try manual access.");
			}
		}
		async function manual() {
			try {
				if (!tab?.id || !site) throw Error();
				await browser.scripting.executeScript({
					target: { tabId: tab.id },
					files: ["/content-scripts/panel.js"],
				});
				const opened = await browser.tabs.sendMessage(tab.id, { type: "open" });
				if (opened === false) {
					setNotice("This store is excluded. Change it in Dashboard.");
					return;
				}
				window.close();
			} catch {
				setNotice("Open an HTTPS checkout or try the offline demo.");
			}
		}
		function finish() {
			browser.storage.local.set({ ready: true });
			setStep(3);
		}
		return (
			<>
				<header>
					<h1>
						<span className="logo">
							<ShoppingCart />
							<Check size={13} />
						</span>
						ScoutMyCart
					</h1>
					<button
						type="button"
						aria-label="Toggle theme"
						onClick={() => {
							browser.storage.local.set({ light: !light });
							setLight(!light);
						}}
					>
						{light ? <Moon /> : <Sun />}
					</button>
				</header>
				{step < 3 && <small>Setup · {step + 1} / 3</small>}
				{step === 0 && (
					<>
						<h2>Scout more. Pay less.</h2>
						<p>
							Compare the amount due, including delivery. You decide when to
							test coupons.
						</p>
						<button type="button" onClick={() => setStep(1)}>
							Get started
						</button>
					</>
				)}
				{(step === 1 || step === 3) && (
					<>
						<h2>
							{step === 1 ? "Checkout detection" : site || "Ready to scout"}
						</h2>
						<p>
							Manual access lasts for this visit. Automatic detection needs site
							permission and never starts a scan.
						</p>
						{site ? (
							<button type="button" onClick={toggle}>
								{enabled ? "Disable" : "Enable"} automatic detection on {site}
							</button>
						) : (
							<p>Enable automatic detection from an HTTPS store later.</p>
						)}
						<button
							type="button"
							onClick={step === 1 ? () => setStep(2) : manual}
						>
							{step === 1 ? "Use manual access" : "Check this page"}
						</button>
					</>
				)}
				{step === 2 && (
					<>
						<h2>You're ready</h2>
						<p>
							Quick and Deep work offline. AI is optional and requires a
							separate companion.
						</p>
						<button
							type="button"
							onClick={() => {
								finish();
								browser.tabs.create({ url: "dashboard.html#assistant" });
							}}
						>
							Set up optional AI
						</button>
						<button type="button" onClick={finish}>
							Skip
						</button>
					</>
				)}
				{step === 3 && (
					<button
						type="button"
						onClick={() => browser.tabs.create({ url: "demo.html" })}
					>
						Open checkout demo
					</button>
				)}
				{step === 3 && (
					<button
						type="button"
						onClick={() => browser.tabs.create({ url: "dashboard.html" })}
					>
						Dashboard
					</button>
				)}
				<p role="status">{notice}</p>
			</>
		);
	}
	createRoot(document.getElementById("root") as HTMLElement).render(<Popup />);
}
void init();
