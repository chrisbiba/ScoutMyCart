import { defineConfig } from "wxt";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
	modules: ["@wxt-dev/module-react"],
	webExt: { disabled: true },
	manifest: {
		name: "ScoutMyCart",
		permissions: ["storage", "activeTab", "scripting"],
		optional_permissions: ["nativeMessaging"],
		optional_host_permissions: ["https://*/*"],
		commands: {
			_execute_action: { suggested_key: { default: "Alt+Shift+S" } },
		},
		description: "Compare final checkout totals with coupons.",
	},
	vite: () => ({
		plugins: [
			{
				name: "literal-root",
				enforce: "pre",
				resolveId(id) {
					const root = process.cwd();
					const collapsed = root.replaceAll("$$", () => "$");
					if (root !== collapsed && id.startsWith(`${collapsed}/entrypoints/`))
						return root + id.slice(collapsed.length);
				},
			},
			tailwind(),
		],
	}),
});
