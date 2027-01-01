import { forwardDiscovery } from "../src/native";
import { record } from "../src/history";
import { update } from "../src/local";
export default defineBackground(() => {
	browser.runtime.onMessage.addListener((message, sender) => {
		if (message?.type !== "discover" || !sender.url || sender.frameId !== 0)
			return;
		return forwardDiscovery(message.request, sender.url, {
			enabled: () =>
				browser.permissions.contains({ permissions: ["nativeMessaging"] }),
			send: (request) =>
				browser.runtime.sendNativeMessage("org.scoutmycart.local", request),
		});
	});
	browser.runtime.onMessage.addListener((message, sender) => {
		if (
			message?.type === "save" &&
			sender.url &&
			new URL(sender.url).hostname === message.item?.site
		)
			return update((data) => record(data, message.item)).then(() => true);
	});
	browser.permissions.onRemoved.addListener(async () => {
		const registered = await browser.scripting.getRegisteredContentScripts();
		for (const entry of registered)
			if (
				entry.matches &&
				!(await browser.permissions.contains({ origins: entry.matches }))
			)
				await browser.scripting.unregisterContentScripts({ ids: [entry.id] });
	});
});
