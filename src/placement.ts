/** Float in an empty right margin only. Otherwise reserve space above the page. */
export function positionPanel(host: HTMLElement) {
	const base =
		"all:initial!important;display:block!important;z-index:2147483647!important;";
	let pending = 0;
	function layout() {
		pending = 0;
		if (!host.isConnected) {
			dispose();
			return;
		}
		const margin = document.documentElement.clientWidth - 368;
		const fits =
			margin >= 640 &&
			Array.from(document.body.children).every((child) => {
				if (child === host) return true;
				const rect = child.getBoundingClientRect();
				return !rect.height || !rect.width || rect.right <= margin;
			});
		const mode = fits ? "fixed" : "relative";
		if (host.style.position === mode) return;
		host.style.cssText =
			base +
			(fits
				? "position:fixed!important;top:0!important;right:0!important;width:360px!important;max-height:100vh!important;overflow:auto!important;"
				: "position:relative!important;grid-column:1/-1!important;flex-basis:100%!important;");
	}
	function schedule() {
		if (!pending) pending = requestAnimationFrame(layout);
	}
	const sizes = new ResizeObserver(schedule);
	function observe() {
		sizes.disconnect();
		for (const child of document.body.children)
			if (child !== host) sizes.observe(child);
		schedule();
	}
	const changes = new MutationObserver(observe);
	function dispose() {
		changes.disconnect();
		sizes.disconnect();
		window.removeEventListener("resize", schedule);
		cancelAnimationFrame(pending);
	}
	changes.observe(document.body, { childList: true });
	window.addEventListener("resize", schedule);
	layout();
	observe();
}
