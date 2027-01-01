import { defineConfig } from "wxt";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
	modules: ["@wxt-dev/module-react"],
	manifest: {
		name: "ScoutMyCart",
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
