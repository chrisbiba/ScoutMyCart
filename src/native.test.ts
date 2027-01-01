import { expect, vi, test } from "vitest";
import { forwardDiscovery } from "./native";
const page = "https://shop.example/checkout?session=private";
const request = {
	provider: "chatgpt",
	site: "shop.example",
	region: "CA",
	codes: [],
};
test("blocks unapproved fields and mismatched senders before contacting the host", async () => {
	const bridge = {
		enabled: vi.fn(async () => true),
		send: vi.fn(async () => ({ offers: [] })),
	};
	for (const patch of [
		{ codes: ["PRIVATE"] },
		{ site: "another.example" },
		{ url: page },
		{ token: "private" },
		{ region: "US,CA" },
	]) {
		expect(
			await forwardDiscovery({ ...request, ...patch }, page, bridge),
		).toHaveProperty("error");
	}
	expect(bridge.enabled).not.toHaveBeenCalled();
	expect(await forwardDiscovery(request, page, bridge)).toEqual({ offers: [] });
	expect(bridge.send).toHaveBeenCalledExactlyOnceWith(request);
});
test("handles permission withdrawal and a missing native host", async () => {
	const send = vi.fn(async () => {
		throw Error("private error");
	});
	expect(
		await forwardDiscovery(request, page, { enabled: async () => false, send }),
	).toEqual({ error: expect.stringMatching(/disabled/) });
	expect(send).not.toHaveBeenCalled();
	expect(
		await forwardDiscovery(request, page, { enabled: async () => true, send }),
	).toEqual({ error: expect.stringMatching(/unavailable/) });
});
