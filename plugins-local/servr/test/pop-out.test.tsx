// The button "Open in the browser" leads to the same place on servr's own address, and is not there without one.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { travelrPath, walkrPath } from "../hold.ts";
import { ServrAddress } from "../own.ts";
import { TravelrView } from "../travelr-view.tsx";
import { WalkrView } from "../walkr-view.tsx";
import servr from "../web.tsx";

const SESSION = "20260102T030405Z-0123456789ab";

let page: PageStandIns;
afterEach(() => page?.close(context));

const linkTo = (address: string) => document.querySelector(`a[href="${address}"][target="_blank"]`);

/** A page of an owner at `address`, with the address of servr that the test can change. */
async function open(address: string, start: string | null) {
	const origin = standInValue(start);
	const standIn: StandIn = {
		serve: (host) =>
			host.serve(ServrAddress, (_params, _principal, _admitted, self) => ({ origin: origin.watch(self) }), {
				admit: () => constant(allow({})),
			}),
	};
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			builtIns: ["things"],
			facets: [{ name: "tenant.servr", facet: servr }],
			serve: [standIn],
			address,
		},
		context,
	);
	return origin;
}

describe("the link to servr", () => {
	it("leads to the open Walkr session, and goes away with the address", async () => {
		const shown = { kind: "session", id: SESSION } as const;
		const origin = await open(walkrPath(shown), "https://servr.example");
		const route = { value: shown, inner: [], go: () => {}, replace: () => {} };
		page.render(<WalkrView focus={null} path={[]} root={null} route={route} />);
		await waitFor(() => assert.ok(linkTo(`https://servr.example/walkr#${SESSION}`) !== null));
		origin.set(null);
		await waitFor(() => assert.ok(linkTo(`https://servr.example/walkr#${SESSION}`) === null));
	});

	it("leads to the open repository", async () => {
		const shown = { kind: "repo", id: "demo repo" } as const;
		await open(travelrPath(shown), "https://servr.example");
		const route = { value: shown, inner: [], go: () => {}, replace: () => {} };
		page.render(<TravelrView focus={null} path={[]} root={null} route={route} />);
		await waitFor(() => assert.ok(linkTo("https://servr.example/travelr/repos/demo%20repo") !== null));
	});
});
