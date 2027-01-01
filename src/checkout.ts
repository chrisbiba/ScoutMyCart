import { minor } from "./money";
import type { Snapshot, Store } from "./engine";
const shapes = [
	[
		".order-summary__sections",
		'input[name="checkout[reduction_code]"]',
		"button.field__input-btn",
		".payment-due__price",
		".total-line--shipping .order-summary__emphasis",
	],
	[
		".woocommerce-checkout",
		"input#coupon_code",
		'button[name="apply_coupon"]',
		".order-total .amount",
		".shipping .amount",
	],
	[
		"[data-checkout-summary]",
		"input[name=coupon]",
		"button[data-apply-coupon]",
		"[data-final-total]",
		"[data-shipping-total]",
	],
] as const;
function one(root: ParentNode, selector: string) {
	const nodes = root.querySelectorAll<HTMLElement>(selector);
	if (
		!nodes[0] ||
		nodes.length !== 1 ||
		!nodes[0].checkVisibility({
			visibilityProperty: true,
			opacityProperty: true,
		})
	)
		throw Error("Missing or ambiguous checkout controls");
	return nodes[0];
}
function controls() {
	const root = one(document, shapes.map((shape) => shape[0]).join(","));
	const matches = shapes.filter((shape) => root.matches(shape[0]));
	if (!matches[0] || matches.length !== 1) throw Error("Unsupported checkout");
	const [, field, action, total, shipping] = matches[0];
	const input = one(root, field);
	if (
		!(input instanceof HTMLInputElement) ||
		input.type !== "text" ||
		input.disabled ||
		input.readOnly ||
		!["", "on", "off"].includes(
			(input.getAttribute("autocomplete") ?? "").trim().toLowerCase(),
		)
	)
		throw Error("Coupon entry unavailable");
	const apply = one(root, action);
	if (
		!(apply instanceof HTMLButtonElement) ||
		apply.type !== "button" ||
		apply.disabled ||
		apply.form !== input.form ||
		(apply.parentElement !== input.parentElement &&
			!input
				.closest(
					"[data-coupon-controls],.field__input-wrapper,.checkout_coupon",
				)
				?.contains(apply)) ||
		apply.hasAttribute("formaction") ||
		apply.hasAttribute("data-remove-coupon")
	)
		throw Error("Unsafe coupon action");
	return {
		root,
		input,
		apply,
		total: one(root, total),
		shipping: one(root, shipping),
	};
}
function read(): Snapshot {
	const { root, total, shipping } = controls();
	const currency = root.dataset.currency ?? total.dataset.currency ?? "";
	if (
		[total, shipping].some(
			(el) => el.dataset.currency && el.dataset.currency !== currency,
		)
	)
		throw Error("Conflicting currency");
	const digits = new Intl.NumberFormat("en", {
		style: "currency",
		currency,
	}).resolvedOptions().maximumFractionDigits;
	if (digits === undefined) throw Error("Currency unavailable");
	const offers = Array.from(
		root.querySelectorAll<HTMLElement>(
			"[data-active-offer],.discount-tag__code,.woocommerce-remove-coupon",
		),
		(el) =>
			el.dataset.activeOffer ?? el.dataset.coupon ?? el.textContent.trim(),
	);
	const blocked = document.querySelector(
		'iframe[src*="captcha"],.g-recaptcha,[data-captcha]',
	)
		? "CAPTCHA detected"
		: root.querySelector("[data-rate-limit]")
			? "Rate limited"
			: undefined;
	return {
		currency,
		digits,
		offers,
		blocked,
		cart: root.dataset.cartId ?? "",
		revision: root.dataset.revision ?? "",
		settled: root.getAttribute("aria-busy") === "false",
		due: minor(total.textContent, currency, digits),
		shipping: minor(shipping.textContent, currency, digits),
	};
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function stable(previous?: Snapshot) {
	for (let i = 0; i < 60; i++) {
		if (previous) await wait(200);
		if (
			document.querySelector(
				'iframe[src*="captcha"],.g-recaptcha,[data-captcha],[data-rate-limit]',
			)
		)
			throw Error("Store challenge or rate limit");
		if (document.querySelector("[aria-busy=true][data-cart-id]")) continue;
		const state = read();
		if (state.blocked) throw Error(state.blocked);
		if (!state.cart || !state.revision || !state.settled)
			throw Error("Checkout cannot be verified");
		if (previous && state.revision === previous.revision) continue;
		await wait(450);
		if (JSON.stringify(state) === JSON.stringify(read())) return state;
	}
	throw Error("Checkout did not settle");
}
export const checkout: Store = {
	delay: 1500,
	read: () => stable(),
	canRestore: (code) => /^[A-Z0-9_-]{1,64}$/.test(code),
	async change(action, code, before) {
		const { root, input, apply } = controls();
		if (JSON.stringify(read()) !== JSON.stringify(before) || before.blocked)
			throw Error("Checkout changed");
		if (action === "apply") {
			if (input.value && input.value !== code)
				throw Error("Clear the coupon field before testing");
			const setter = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set;
			setter?.call(input, code);
			input.dispatchEvent(new Event("input", { bubbles: true }));
			input.dispatchEvent(new Event("change", { bubbles: true }));
			if (
				input.value !== code ||
				!apply.isConnected ||
				apply.disabled ||
				apply.type !== "button" ||
				controls().apply !== apply ||
				JSON.stringify(read()) !== JSON.stringify(before)
			)
				throw Error("Coupon controls changed");
			apply.click();
		} else {
			const remove = one(
				root,
				`button[data-remove-coupon="${CSS.escape(code)}"]`,
			);
			if (
				!(remove instanceof HTMLButtonElement) ||
				remove.type !== "button" ||
				remove.hasAttribute("formaction") ||
				remove === apply ||
				remove.disabled
			)
				throw Error("Cannot safely remove trial");
			remove.click();
		}
		return stable(before);
	},
};
