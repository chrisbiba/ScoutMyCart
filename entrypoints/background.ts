export default defineBackground(() => {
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
