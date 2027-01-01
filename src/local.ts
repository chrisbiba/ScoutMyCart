import { empty, parseData, type Data } from "./history";
export async function loadData() {
	const { history } = await browser.storage.local.get("history");
	return history === undefined ? empty() : parseData(history);
}
export async function update(change: (data: Data) => Data) {
	return navigator.locks.request("local-history", async () => {
		const data = parseData(change(await loadData()));
		await browser.storage.local.set({ history: data });
		return data;
	});
}
