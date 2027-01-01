import { createRoot } from "react-dom/client";
import { ShoppingCart } from "lucide-react";
import "../../src/base.css";
createRoot(document.getElementById("root") as HTMLElement).render(
	<>
		<h1>
			<ShoppingCart />
			ScoutMyCart
		</h1>
		<p className="my-4">Scout more. Pay less.</p>
		<button
			type="button"
			onClick={() => browser.tabs.create({ url: "demo.html" })}
		>
			Open checkout demo
		</button>
	</>,
);
