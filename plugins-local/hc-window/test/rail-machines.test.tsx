// The "+" of a machine in the left rail, with a stand-in for the dialogs of `tenant.hc-start`.
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, defineFacet } from "@earendil-works/pi-roam/v1";
import { DESKTOP, ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, standInValue } from "@earendil-works/pi-roam/v1/testing/page";
import { Components, componentOf } from "@earendil-works/pi-roam/v1/web";
import { waitFor } from "@testing-library/dom";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import { HcWindow, type Live, type Overview, type Space } from "../own.ts";
import { StartDialog } from "../start-dialog.ts";
import web from "../web.tsx";
import { WindowView } from "../window-view.tsx";
import { home, terminal, terminals } from "./stand-in-terminal.tsx";

type DialogProps = ComponentProps<typeof StartDialog>;

const node = { within: null, share: 1, address: "", closed: false, front: false } as const;

/** A space with one terminal. */
const spaceOf = (id: string, machine: string, address: string): Space => ({
	id,
	kind: "space",
	name: id,
	machine,
	tabs: [
		{
			id: `${id}-tab`,
			name: "1",
			nodes: [
				{ ...node, kind: "row" },
				{ ...node, kind: "pane", within: 0, address },
			],
		},
	],
});

const live: Live = {
	kind: "live",
	machines: [
		{ name: "far", state: "connected" },
		{ name: "near", state: "connected" },
	],
	spaces: [spaceOf("s1", "", "t1")],
	terminals: [terminal("t1")],
	ended: [],
};

const asked: DialogProps["ask"][] = [];
let start: (address: string) => void;

function StandInDialog({ ask, onStarted, onClose }: DialogProps) {
	start = (address) => {
		onClose();
		onStarted(address);
	};
	const noted = useRef(false);
	useEffect(() => {
		// The test's page replays a mount.
		if (!noted.current) asked.push(ask);
		noted.current = true;
	}, [ask]);
	return null;
}

const dialogs = defineFacet((_host, self) => {
	self.contribute(Components, [componentOf(StartDialog, StandInDialog)]);
});

function Window() {
	const [address, go] = useState<string | undefined>("t1");
	return <WindowView focus={null} path={[]} root={null} route={{ value: address, inner: [], go, replace: go }} />;
}

let page: PageStandIns;
afterEach(() => page.close(context));

it("starts the shell on the machine of the +, and shows it", async () => {
	const overview = standInValue<Overview>(live);
	page = await pageStandIns(
		{
			as: { person: ids.person("anna"), name: "Anna", owner: true },
			viewport: DESKTOP,
			serve: [
				{
					serve: (host) =>
						host.serve(
							HcWindow,
							(_params, _who, _admitted, self) => ({
								overview: overview.watch(self),
								arrange: async () => ({ kind: "arranged" as const }),
							}),
							{ admit: () => constant(allow({})) },
						),
				},
			],
			builtIns: ["things", "layout"],
			facets: [
				{ name: "pi.home", facet: home },
				{ name: "tenant.hc-window", facet: web },
				{ name: "tenant.hc-terminal", facet: terminals },
				{ name: "tenant.hc-start", facet: dialogs },
			],
		},
		context,
	);
	page.render(<Window />);
	const press = async (selector: string) => {
		const found = await waitFor(() => {
			const element = document.querySelector<HTMLElement>(selector);
			assert.ok(element !== null);
			return element;
		});
		await page.user.click(found);
	};
	await press('[data-hc-menu="new:far"]');
	await press('[data-hc-act="new-shell"]');
	await waitFor(() => assert.deepEqual(asked, [{ kind: "new-shell", machine: "far" }]));
	start("far/t9");
	overview.set({
		...live,
		spaces: [...live.spaces, spaceOf("far/s9", "far", "far/t9")],
		terminals: [...live.terminals, terminal("far/t9")],
	});
	await waitFor(() => assert.ok(document.querySelector('[data-hc-window="far/t9"]') !== null));
	await waitFor(() => assert.equal(document.activeElement?.getAttribute("aria-label"), "far/t9"));
	assert.deepEqual(page.errors, []);
});
