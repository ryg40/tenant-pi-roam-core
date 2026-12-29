// The button "Open in the browser" leads to the same stored page on servr's own address.

import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { ArtifactsView } from "../artifacts-view.tsx";
import { pathTo } from "../hold.ts";
import { ServrAddress } from "../own.ts";
import artifacts from "../web.tsx";

const SLUG = "0".repeat(32);

let page: PageStandIns;
afterEach(() => page?.close(context));

it("leads to the open artifact", async () => {
	const standIn: StandIn = {
		serve: (host) =>
			host.serve(ServrAddress, () => ({ origin: constant("https://servr.example") }), {
				admit: () => constant(allow({})),
			}),
	};
	const shown = { kind: "page", slug: SLUG } as const;
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [{ name: "tenant.artifacts", facet: artifacts }],
			serve: [standIn],
			address: pathTo(shown),
		},
		context,
	);
	const route = { value: shown, inner: [], go: () => {}, replace: () => {} };
	page.render(<ArtifactsView focus={null} path={[]} root={null} route={route} />);
	const link = `a[href="https://servr.example/v/${SLUG}"][target="_blank"]`;
	await waitFor(() => assert.ok(document.querySelector(link) !== null));
});
