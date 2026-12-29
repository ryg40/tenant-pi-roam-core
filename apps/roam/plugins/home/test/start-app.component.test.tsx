// The start app (`start-app.tsx`), what `/` opens on a Pi whose default is it, on the real server, with another plugin
// telling where Coding leads an owner: a new Pi's owner gets the first run, then, once its intro ended here or a provider
// reaches new sessions, the address told; everyone else gets Home. Each replaces the address: Back never meets `/`.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { AppsIcon, appView, homePath, navigate, plugin, useMe, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { PageRoot } from "@earendil-works/pi-roam/v1/web/kit";
import { waitFor } from "@testing-library/dom";
import { useLayoutEffect } from "react";
import { apiKeyProvider } from "../../../test/api-key-provider.node.ts";
import { back, here, present, worldPage } from "../../../test/world-page.tsx";
import { HomeApp, StartApp } from "../contract.ts";
import { homePart } from "../contract.web.ts";

const acme = plugin("acme-desk");
const messages = acme.messages({ en: { desk: "Desk" } });
const DESK = acme.app("desk");
const DESK_PATH = homePath([], DESK);
const HOME_PATH = homePath([], HomeApp);

/** A plugin with a page for owners, where Coding leads them. */
const desk = defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	appView(self, {
		id: DESK,
		title: messages.message("desk"),
		icon: AppsIcon,
		component: () => <p data-desk="" />,
		listed: false,
	});
	homePart(self, {
		slot: "coding",
		part: acme.id("coding"),
		component: ({ onPath }) => {
			const me = useMe();
			const owner = me?.kind === "person" && me.owner;
			useLayoutEffect(() => onPath(owner ? DESK_PATH : null), [onPath, owner]);
			return null;
		},
	});
});

/** The page's root, as the page draws it. */
function Root() {
	const Frame = useRegistry(PageRoot);
	return Frame === undefined ? null : <Frame />;
}

/** Waits until the page is at `url`. */
const at = (url: string) => waitFor(() => assert.equal(here(), url));

/** The page at `/` for an owner or a viewer, on a Pi with a model provider or a new one. */
async function open(as: "owner" | "viewer", provider: boolean) {
	const { page } = await worldPage(
		{
			as,
			builtIns: ["chrome", "things", "layout", "preferences", "home", "transcript", "mentions", "providers"],
			facets: [{ name: "acme-desk", facet: desk }],
		},
		async ({ pi, things }) => {
			await things.setDefaultApp({ app: StartApp });
			if (provider) await apiKeyProvider(pi, builtInKindOf("opencode-go")!.name, "OpenCode");
			return {};
		},
	);
	page.render(<Root />);
	return page;
}

describe("what `/` opens", () => {
	it("is the first run for a new Pi's owner, and the owners' page once they come back past its intro", async () => {
		await open("owner", false);
		await present("[data-home-intro]");
		await at(HOME_PATH);
		dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
		await waitFor(() => assert.ok(document.querySelector("[data-home-intro]") === null));
		navigate("/");
		await present("[data-desk]");
		await at(DESK_PATH);
	});

	it("is the owners' page for an owner whose Pi has a provider, and Back passes `/`", async () => {
		await open("owner", true);
		await present("[data-desk]");
		await at(DESK_PATH);
		navigate(HOME_PATH);
		await present("[data-home-back]");
		navigate("/");
		await present("[data-desk]");
		await back();
		await present("[data-home-back]");
		await at(HOME_PATH);
	});

	it("is Home for a person who is no owner", async () => {
		await open("viewer", true);
		await present("[data-home-view]");
		await at(HOME_PATH);
	});
});
