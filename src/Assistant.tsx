import { useState } from "react";
import { parseOffers, type Offer } from "./discovery";
export function Assistant({
	region,
	offers,
	accept,
	disabled,
}: {
	region: string;
	offers: Offer[];
	accept: (offers: Offer[], ranking: boolean) => void;
	disabled: boolean;
}) {
	const [provider, select] = useState("chatgpt");
	const [message, setMessage] = useState("");
	const [loading, setLoading] = useState(false);
	const ranking = ["gemini", "ollama"].includes(provider);
	const codes = ranking
		? offers.filter((x) => x.source === "Merchant feed").map((x) => x.code)
		: [];
	const site = location.hostname;
	async function run() {
		setLoading(true);
		try {
			const reply = await browser.runtime.sendMessage({
				type: "discover",
				request: { provider, site, region, codes },
			});
			if (reply?.error) {
				setMessage(String(reply.error).slice(0, 160));
				return;
			}
			if (ranking) {
				const order: unknown = reply.order;
				if (!Array.isArray(order) || order.some((x) => !codes.includes(x)))
					throw Error();
				accept(
					[...offers].sort(
						(a, b) => order.indexOf(a.code) - order.indexOf(b.code),
					),
					true,
				);
				setMessage("Ranked. Review terms and select Deep.");
			} else {
				const results = parseOffers(
					reply.offers,
					region,
					location.origin,
					"Web search",
				);
				accept(
					[...offers.filter((o) => o.source !== "Web search"), ...results],
					false,
				);
				setMessage(
					results.length
						? "Review sources, confirm eligibility and select Deep."
						: "No verified source links returned.",
				);
			}
		} catch {
			setMessage("No valid response. Enable the companion in Dashboard.");
		} finally {
			setLoading(false);
		}
	}
	return (
		<details>
			<summary>Optional AI</summary>
			<label>
				Provider{" "}
				<select
					value={provider}
					disabled={loading}
					onChange={(event) => {
						select(event.target.value);
						setMessage("");
					}}
				>
					<option value="chatgpt">ChatGPT plan</option>
					<option value="openai">OpenAI API</option>
					<option value="claude">Claude API</option>
					<option value="gemini">Gemini API</option>
					<option value="ollama">Ollama</option>
				</select>
			</label>
			<p>
				{provider === "chatgpt"
					? "Uses your ChatGPT allowance if eligible. Search depends on model and workspace."
					: provider === "ollama"
						? "Local model only. Disable Ollama cloud features."
						: "Separate API billing or quota applies. Search may cost extra."}
			</p>
			<p>
				{ranking
					? "Rank published merchant codes only. No live search."
					: "Search for public offers."}{" "}
				Shared with {provider} · {site} · {region || "enter country above"}{" "}
				{codes.join(", ")}
			</p>
			<button
				type="button"
				disabled={
					disabled ||
					loading ||
					region.length !== 2 ||
					(ranking && !codes.length)
				}
				onClick={(e) => {
					if (e.isTrusted) void run();
				}}
			>
				{loading ? "Waiting…" : ranking ? "Rank offers" : "Search once"}
			</button>
			<p role="status">{message}</p>
		</details>
	);
}
export function Setup() {
	const [notice, setNotice] = useState("");
	async function toggle(enable: boolean) {
		try {
			const scope = { permissions: ["nativeMessaging" as const] };
			const changed = enable
				? await browser.permissions.request(scope)
				: await browser.permissions.remove(scope);
			setNotice(
				changed
					? enable
						? "Permission granted. Choose a provider in Sources."
						: "Companion disconnected. Remove stored credentials with the companion CLI."
					: "Permission unchanged.",
			);
		} catch {
			setNotice("Native messaging unavailable.");
		}
	}
	return (
		<article id="assistant">
			<h2>Optional AI companion</h2>
			<p>
				Install the separate companion for extension ID{" "}
				<code>{browser.runtime.id}</code>. Configure credentials in your
				terminal. Select Sources on a checkout to review each request before
				sending.
			</p>
			<p>
				ChatGPT plan usage requires separate consent. OpenAI and Claude API
				search and Gemini ranking can incur charges. Ollama ranks locally.
			</p>
			<button type="button" onClick={() => toggle(true)}>
				Enable companion
			</button>
			<button type="button" onClick={() => toggle(false)}>
				Disconnect
			</button>
			<p role="status">{notice}</p>
		</article>
	);
}
