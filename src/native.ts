import { domain } from "./history";

export type DiscoveryRequest = {
	provider: string;
	site: string;
	region: string;
	codes: string[];
};
type Bridge = {
	enabled: () => Promise<boolean>;
	send: (value: DiscoveryRequest) => Promise<unknown>;
};
export async function forwardDiscovery(
	input: unknown,
	url: string,
	bridge: Bridge,
) {
	const denied = { error: "Invalid offer request." };
	if (!input || typeof input !== "object" || !URL.canParse(url)) return denied;
	const { provider, site, region, codes } = input as DiscoveryRequest;
	const page = new URL(url);
	if (
		page.protocol !== "https:" ||
		!domain(site) ||
		page.hostname !== site ||
		typeof region !== "string" ||
		!/^[A-Z]{2}$/.test(region) ||
		!["openai", "claude", "chatgpt", "gemini", "ollama"].includes(provider) ||
		!Array.isArray(codes) ||
		codes.length > 40 ||
		codes.some(
			(code) =>
				typeof code !== "string" || !/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(code),
		) ||
		codes.length > 0 !== ["ollama", "gemini"].includes(provider) ||
		Object.keys(input).length !== 4
	)
		return denied;
	try {
		if (!(await bridge.enabled()))
			return { error: "Companion disabled. Enable it in Dashboard." };
		return await bridge.send({ provider, site, region, codes });
	} catch {
		return {
			error: "Companion unavailable. Check installation and permission.",
		};
	}
}
