// The stand-in app that makes the links to the terminal available in a chat or the inbox.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { appView, plugin, TerminalIcon } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../messages.ts";

const terminals = defineFacet((_host, self) => {
	appView(self, {
		id: plugin("tenant.hc-terminal").app("terminal"),
		title: messages.message("terminal"),
		icon: TerminalIcon,
		component: () => null,
		listed: false,
	});
});

export const terminalPage = {
	builtIns: ["things", "layout"],
	facets: [{ name: "tenant.hc-terminal", facet: terminals }],
} as const;
