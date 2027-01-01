import { Setup } from "../../src/Assistant";
import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import {
	csv,
	domain,
	empty,
	parseData,
	summarize,
	type Data,
} from "../../src/history";
import { loadData, update } from "../../src/local";
import "../../src/base.css";
import "./style.css";
function download(name: string, content: string) {
	const a = document.createElement("a");
	a.href = URL.createObjectURL(
		new Blob([content], { type: "text/plain;charset=utf-8" }),
	);
	a.download = `scoutmycart.${name}`;
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Dashboard() {
	const [data, setData] = useState(empty);
	const [more, setMore] = useState(false);
	const [days, setDays] = useState(0);
	const [notice, setNotice] = useState("");
	const [site, setSite] = useState("");
	const [reset, setReset] = useState(false);
	useEffect(() => {
		async function refresh() {
			document.body.classList.toggle(
				"light",
				!!(await browser.storage.local.get("light")).light,
			);
			setData(await loadData());
		}
		void refresh();
		browser.storage.local.onChanged.addListener(refresh);
		return () => browser.storage.local.onChanged.removeListener(refresh);
	}, []);
	const rows = data.entries.filter(
		(x) => !days || Date.now() - x.date <= days * 86400000,
	);
	const totals = summarize(rows);
	const stores = [...new Set(rows.map((x) => x.site))];
	const successes = rows.filter((x) => x.saved > 0);
	const trials = rows.reduce((n, x) => n + x.trials, 0);
	async function save(change: (data: Data) => Data) {
		try {
			setData(await update(change));
			setNotice("Saved locally.");
		} catch {
			setNotice("Could not save changes.");
		}
	}
	function toggle(key: "favorites" | "excluded", value: string) {
		if (!domain(value)) {
			setNotice("Enter a domain such as shop.example.");
			return;
		}
		void save((d) => ({
			...d,
			[key]: d[key].includes(value)
				? d[key].filter((x) => x !== value)
				: [...d[key], value],
		}));
	}
	async function restore(file: File) {
		try {
			if (file.size > 4000000) throw Error();
			const imported = parseData(JSON.parse(await file.text()));
			await save((d) => ({
				...d,
				entries: [...d.entries, ...imported.entries],
				favorites: [...d.favorites, ...imported.favorites],
				excluded: [...d.excluded, ...imported.excluded],
			}));
		} catch {
			setNotice("Invalid history file. No changes made.");
		}
	}
	async function clear() {
		const registrations = await browser.scripting.getRegisteredContentScripts();
		if (registrations.length)
			await browser.scripting.unregisterContentScripts();
		const grants = await browser.permissions.getAll();
		if (grants.permissions?.includes("nativeMessaging"))
			await browser.permissions.remove({ permissions: ["nativeMessaging"] });
		if (grants.origins?.length)
			await browser.permissions.remove({ origins: grants.origins });
		await browser.storage.local.clear();
		setReset(false);
		setMore(false);
		setSite("");
		setDays(0);
		setNotice("Reset complete. Reload open checkout tabs.");
	}
	return (
		<>
			<header>
				<h1>ScoutMyCart</h1>
				<button
					type="button"
					onClick={() => browser.tabs.create({ url: "demo.html" })}
				>
					Open checkout demo
				</button>
			</header>
			<h2>Savings overview</h2>
			{!rows.length && (
				<p>No scans in this period. Demo activity stays separate.</p>
			)}
			<div className="cards">
				{totals.map((t) => (
					<article key={t.currency}>
						<small>Confirmed savings</small>
						<h2>{t.confirmed}</h2>
						<p>Discovered · {t.discovered}</p>
						<p>Best discount · {t.best}</p>
						{more && <p>Average discount · {t.average}</p>}
						<figure>
							<figcaption>Recent savings per cart · {t.currency}</figcaption>
							{rows
								.filter((x) => x.currency === t.currency)
								.slice(0, 7)
								.reverse()
								.map((x) => (
									<meter
										key={x.id}
										aria-label={x.site}
										value={x.saved}
										max={Math.max(
											1,
											...rows
												.filter((y) => y.currency === t.currency)
												.map((y) => y.saved),
										)}
									/>
								))}
						</figure>
					</article>
				))}
			</div>
			<p>
				{new Set(successes.flatMap((x) => x.codes)).size} successful coupons ·{" "}
				{stores.length} stores scanned
			</p>
			<button type="button" aria-expanded={more} onClick={() => setMore(!more)}>
				{more ? "View Less" : "View More"}
			</button>
			{more && (
				<article>
					<label>
						Period{" "}
						<select
							value={days}
							onChange={(event) => setDays(Number(event.target.value))}
						>
							<option value="0">All time</option>
							<option value="7">Weekly</option>
							<option value="30">Monthly</option>
							<option value="365">Yearly</option>
						</select>
					</label>
					<p>
						{trials} codes tested ·{" "}
						{rows.length
							? Math.round((successes.length * 100) / rows.length)
							: 0}
						% successful carts
					</p>
					<p>
						{["Quick", "Deep", "AI"]
							.map(
								(mode) =>
									`${mode} ${rows.filter((x) => x.mode === mode).length}`,
							)
							.join(" · ")}
					</p>
					<h3>Top stores by successful carts</h3>
					{stores
						.map((name) => ({
							name,
							count: successes.filter((x) => x.site === name).length,
						}))
						.sort((a, b) => b.count - a.count)
						.slice(0, 5)
						.map((x) => (
							<p key={x.name}>
								{x.name} · {x.count}
							</p>
						))}
				</article>
			)}
			<h2>{more ? "History" : "Recent activity"}</h2>
			{rows.slice(0, more ? undefined : 3).map((x) => (
				<article key={x.id}>
					<strong>{x.site}</strong> · {new Date(x.date).toLocaleDateString()} ·{" "}
					{x.mode}
					<p>
						{x.codes.join(" + ")} · {x.currency}{" "}
						{(x.saved / 10 ** x.digits).toFixed(x.digits)} saved
					</p>
					{x.saved > 0 && (
						<button
							type="button"
							onClick={() =>
								save((d) => ({
									...d,
									entries: d.entries.map((y) =>
										y.id === x.id ? { ...y, confirmed: !y.confirmed } : y,
									),
								}))
							}
						>
							{x.confirmed ? "Undo confirmation" : "Confirm purchase"}
						</button>
					)}
					<button type="button" onClick={() => toggle("favorites", x.site)}>
						{data.favorites.includes(x.site) ? "Unfavorite" : "Favorite"}
					</button>
				</article>
			))}
			<h2>Store preferences</h2>
			<input
				aria-label="Store domain"
				value={site}
				placeholder="shop.example"
				onChange={(event) => setSite(event.target.value.trim().toLowerCase())}
			/>
			<div>
				{(["favorites", "excluded"] as const).map((key) => (
					<article key={key}>
						<button type="button" onClick={() => toggle(key, site)}>
							{key === "favorites" ? "Toggle favorite" : "Toggle exclusion"}
						</button>
						{data[key].map((value) => (
							<button
								type="button"
								key={value}
								onClick={() => toggle(key, value)}
							>
								Remove {value}
							</button>
						))}
					</article>
				))}
			</div>
			<Setup />
			<h2>Local data</h2>
			<p>
				Exports include personal codes and stores. Keep them private. Import
				merges history by cart. Alt+Shift+S opens the extension.
			</p>
			<div>
				<button
					type="button"
					onClick={() => download("json", JSON.stringify(data))}
				>
					Export JSON
				</button>
				<button type="button" onClick={() => download("csv", csv(data))}>
					Export CSV
				</button>
			</div>
			<label>
				Import JSON{" "}
				<input
					type="file"
					accept=".json"
					onChange={(event) => {
						const file = event.target.files?.[0];
						if (file) void restore(file);
						event.target.value = "";
					}}
				/>
			</label>
			<p role="status">{notice}</p>
			<button type="button" onClick={() => setReset(!reset)}>
				{reset ? "Cancel" : "Reset"}
			</button>
			{reset && (
				<button type="button" onClick={clear}>
					Erase local history, preferences and site permissions
				</button>
			)}
		</>
	);
}
createRoot(document.getElementById("root") as HTMLElement).render(
	<Dashboard />,
);
