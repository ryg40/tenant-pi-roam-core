// The page in a real browser: without Architecture an owner gets the example and why, another person gets nothing, and a
// name in a table stays text on the page and in the file.

import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { useState } from "react";
import type { Shape } from "../architecture-contract.ts";
import { Diagram } from "../diagram.tsx";
import { Desk, DiagramView } from "../diagram-view.tsx";
import { draw } from "../draw.ts";
import { EXAMPLE } from "../example.ts";
import { pngFile, svgFile } from "../export.ts";
import { diagramRoute, EXAMPLE_VIEW, type Place, type Source, START } from "../hold.ts";
import { wideScene } from "../layout.ts";
import { LOOKS } from "../look.ts";
import { detail, services } from "../plan.ts";
import { sheetOf, TEMPLATES } from "../templates.ts";
import type { Thing } from "../things.ts";
import { WORDS } from "./words.ts";

function Page({ view }: { readonly view: string | undefined }) {
	const [value, go] = useState<Place>({ ...START, view });
	const props = { focus: null, route: { value, go } } as unknown as Parameters<typeof DiagramView>[0];
	// The page of the app gives the view its height.
	return (
		<div style={{ display: "flex", blockSize: 700 }}>
			<DiagramView {...props} />
		</div>
	);
}

const drawing = () => document.querySelector("[data-diagram]");

it("shows an owner the example, and the other levels at a press", async () => {
	const page = await componentPage({ as: "owner" });
	page.render(<Page view={EXAMPLE_VIEW} />);
	await page.screen.findByText("Halcyon Lab");
	assert.ok(drawing()!.textContent!.includes("198.51.100.41"));
	await page.user.click(page.screen.getByRole("switch", { name: /Hide names/ }));
	await waitFor(() => assert.ok(!/192\.0\.2\.|198\.51\.100\.|203\.0\.113\./.test(drawing()!.textContent!)));
	assert.ok(!/atlas|orion|Halcyon/.test(drawing()!.textContent!));
	await page.user.click(page.screen.getByRole("switch", { name: /Hide names/ }));

	await page.user.click(page.screen.getByText("Overview"));
	await waitFor(() => assert.ok(!drawing()!.textContent!.includes("198.51.100.41")));
	await page.user.click(page.screen.getByRole("button", { name: "Open Smart Home" }));
	await waitFor(() => assert.ok(drawing()!.textContent!.includes("198.51.100.242")));
	await page.user.click(page.screen.getByRole("button", { name: "Open Smart Home" }));
	await waitFor(() => assert.ok(!drawing()!.textContent!.includes("Immich")));
	assert.ok(drawing()!.textContent!.includes("Homebridge"));
});

it("says why the example shows when Architecture is not there", async () => {
	const page = await componentPage({ as: "owner", expectErrors: "Architecture is not there" });
	page.render(<Page view={undefined} />);
	await page.screen.findByText(/plugin Architecture does not answer/, {}, { timeout: 15_000 });
	assert.ok(drawing()!.textContent!.includes("Halcyon Lab"));
});

type Config = Shape["views"][number]["config"];

/** The page over `source`. `asked` gets each address that it asks for. */
function Tables({
	source,
	start,
	asked,
}: {
	readonly source: Source;
	readonly start: Place;
	readonly asked: string[];
}) {
	const [place, setPlace] = useState(start);
	const onPlace = (next: Place) => {
		asked.push(diagramRoute.format(next).join("/"));
		setPlace(next);
	};
	return (
		<div style={{ display: "flex", blockSize: 700 }}>
			<Desk {...{ source, place, onPlace }} />
		</div>
	);
}

it("shows no name of a view, a table or a group while names are hidden, and never puts a group in the address", async () => {
	const field = { type: "text", options: [], target: null, inverse: "" } satisfies Partial<Shape["fields"][number]>;
	const config = {
		layout: "grid",
		columns: [],
		filter: { join: "and", rules: [] },
		sorts: [],
		group: null,
	} satisfies Config;
	const source: Source = {
		kind: "ready",
		shape: {
			tables: [
				{ id: 1, name: "Zelpha's things", primary: 1 },
				{ id: 2, name: "Zelpha's other things", primary: 3 },
			],
			fields: [
				{ ...field, id: 1, table: 1, name: "Name" },
				{ ...field, id: 2, table: 1, name: "Group" },
				{ ...field, id: 3, table: 2, name: "Name" },
				{ ...field, id: 4, table: 2, name: "Group" },
			],
			views: [{ id: 5, table: 1, name: "Zelpha's devices", config }],
		},
		records: [{ id: 17, table: 1, key: "k17", values: { 1: "Lamp", 2: "Zelpha's corner" }, off: [] }],
	};
	const asked: string[] = [];
	const page = await componentPage({ as: "owner" });
	page.render(<Tables {...{ source, asked }} start={{ ...START, view: "5" }} />);
	const isNamed = () => document.documentElement.outerHTML.includes("Zelpha");
	await page.user.click(await page.screen.findByRole("button", { name: "Open Zelpha's corner" }));
	// The address of the group has the record in it.
	const address = "5/detail/cluster/17";
	await waitFor(() => assert.equal(asked.at(-1), address));
	assert.ok(isNamed());

	await page.user.click(page.screen.getByRole("switch", { name: /Hide names/ }));
	await waitFor(() => assert.ok(drawing()?.textContent?.includes("Zelpha") === false));
	assert.ok(!isNamed());
	await page.user.click(document.querySelector('[data-diagram-choice="view"]')!);
	await page.screen.findByRole("option", { name: "Example" });
	assert.ok(!isNamed());
	await page.user.keyboard("{Escape}");

	await page.user.click(page.screen.getByText("Services"));
	await waitFor(() => assert.notEqual(asked.at(-1), address));
	await page.user.click(await page.screen.findByRole("button", { name: /^Open / }));
	await waitFor(() => assert.equal(asked.at(-1), address));
	assert.ok(drawing() !== null);
	assert.ok(!isNamed());
	assert.ok(!asked.join().includes("Zelpha"), asked.join());
});

it("shows the example with its buttons when the address names a host of tables that are not there", async () => {
	const start = { ...START, view: "5", level: "detail", subject: { kind: "host", id: "17" } } as const;
	const page = await componentPage({ as: "owner" });
	page.render(<Tables asked={[]} source={{ kind: "missing" }} start={start} />);
	await waitFor(() => assert.ok(document.querySelector("[data-diagram-note]") !== null));
	assert.ok(drawing() !== null);
	for (const name of [/SVG/, /PNG/]) assert.ok(page.screen.queryByRole("button", { name }) !== null, String(name));
});

it("draws each template in the style of the person, and keeps both over a reload", async () => {
	const asked: string[] = [];
	const page = await componentPage({ as: "owner" });
	page.render(<Tables asked={asked} source={{ kind: "missing" }} start={{ ...START, view: EXAMPLE_VIEW }} />);
	const choose = async (mark: string, name: string) => {
		await page.user.click(document.querySelector(`[data-diagram-choice="${mark}"]`)!);
		await page.user.click(await page.screen.findByRole("option", { name }));
	};
	await waitFor(() => assert.ok(drawing() !== null));
	const ground = () => drawing()!.querySelector("stop")!.getAttribute("stop-color");
	await choose("style", "Light keynote");
	await waitFor(() => assert.equal(ground(), LOOKS.light.ground[0]));
	await choose("style", "Dark executive");
	await waitFor(() => assert.equal(ground(), LOOKS.dark.ground[0]));
	for (const [name, text] of [
		["Network", "Switching and Wi-Fi"],
		["Compute", "Accelerators"],
		["Services", "Way in"],
	] as const) {
		await choose("template", name);
		await waitFor(() => assert.ok(drawing()!.textContent!.includes(text), name));
		assert.equal(ground(), LOOKS.dark.ground[0]);
		const again = diagramRoute.parse(asked.at(-1)!.split("/"));
		assert.equal(again?.value.template, name.toLowerCase());
		assert.equal(again?.value.style, "dark");
	}
	// A group has its details in the template for all.
	await page.user.click(page.screen.getByRole("button", { name: "Open Smart Home" }));
	await waitFor(() => assert.ok(!drawing()!.textContent!.includes("Way in")));
	assert.ok(drawing()!.textContent!.includes("Homebridge"));
});

it("opens an address of version 0.1.0 as before", () => {
	for (const [address, level, subject] of [
		["all-1/overview", "overview", undefined],
		["5/services", "services", undefined],
		["5/detail/cluster/17", "detail", { kind: "cluster", id: "17" }],
		["5/detail/host/17", "detail", { kind: "host", id: "17" }],
	] as const) {
		const place = diagramRoute.parse(address.split("/"))?.value;
		assert.deepEqual(place, { view: address.split("/")[0], template: "all", style: "theme", level, subject });
		assert.equal(diagramRoute.format(place!).join("/"), address);
	}
});

it("does not say that a view has no host when nothing runs on its host", async () => {
	const field = { target: null, inverse: "", options: [] };
	const kinds = ["Server", "Phone"].map((name, at) => ({ id: at + 1, name, color: "gray" as const }));
	const sourceOf = (kind: number): Source => ({
		kind: "ready",
		shape: {
			tables: [{ id: 1, name: "Things", primary: 1 }],
			fields: [
				{ ...field, id: 1, table: 1, name: "Name", type: "text" },
				{ ...field, id: 2, table: 1, name: "Group", type: "text" },
				{ ...field, id: 3, table: 1, name: "Kind", type: "select", options: kinds },
			],
			views: [],
		},
		records: [{ id: 17, table: 1, key: "k17", values: { 1: "Box", 2: "Other", 3: kind }, off: [] }],
	});
	const page = await componentPage({ as: "owner" });
	const start = { ...START, view: "", template: "compute", level: "services" } as const;
	page.render(<Tables asked={[]} source={sourceOf(1)} start={start} />);
	// The empty view of an address that a person made while the tables were read is that of all records.
	await waitFor(() => assert.ok(drawing()?.textContent?.includes("Box")));
	await page.user.click(page.screen.getByText("Detail"));
	const empty = await page.screen.findByRole("heading", { level: 1 });
	const withHost = empty.textContent;
	page.render(<Tables asked={[]} key="phone" source={sourceOf(2)} start={start} />);
	await waitFor(() => assert.ok(!document.body.textContent!.includes(withHost!)));
	assert.notEqual((await page.screen.findByRole("heading", { level: 1 })).textContent, withHost);
});

it("gives a person who is no owner nothing", async () => {
	const page = await componentPage({ as: "editor" });
	page.render(<Page view={EXAMPLE_VIEW} />);
	await page.screen.findByText("Not available");
	assert.equal(drawing(), null);
});

it("keeps a hostile name as text on the page and in the files", async () => {
	const page = await componentPage({ as: "owner", builtIns: [] });
	const names = ['"><img src=x onerror=alert(1)>', "</text><script>alert(2)</script>"];
	const all: readonly Thing[] = names.map((name, at) => ({
		...{ ...EXAMPLE.all[0]!, id: `t${at}`, name, model: name, address: name, role: name, kind: name, group: name },
		...{ logo: name, connectedTo: [], runsOn: [] },
	}));
	const things = { title: names[0]!, shown: all, all };
	const paint = { theme: "light", measure: () => 1, legend: { network: "", runs: "" } } as const;
	// The same names on a server, a switch, an app and a machine: each template has something to draw.
	const kinds = ["Server", "Switch", "App", "Virtual machine", "Database"];
	const placed = kinds.map((kind, at): Thing => {
		const name = names[at % 2]!;
		const links = { runsOn: kind === "App" ? ["p0"] : [], connectedTo: kind === "Server" ? ["p1"] : [] };
		return { ...all[0]!, ...links, id: `p${at}`, kind, name, network: name, port: name, cpu: name, storage: name };
	});
	const templates = TEMPLATES.map(
		(template) =>
			sheetOf(
				{
					things: { title: names[1]!, shown: placed, all: placed },
					template,
					level: "services",
					subject: undefined,
				},
				WORDS,
			)!,
	);
	for (const sheet of [
		services(things, WORDS),
		detail(things, { kind: "cluster", id: names[1]! }, WORDS)!,
		...templates,
	]) {
		const drawn = draw(sheet, wideScene(sheet.plan), paint);
		page.render(
			<Diagram drawn={drawn} isFull={false} label="" nameOf={(name) => name} near={undefined} onGo={() => {}} />,
		);
		await waitFor(() => assert.ok(drawing()?.textContent?.includes(names[1]!)));
		assert.equal(document.querySelectorAll("img, svg script").length, 0);

		const text = await (await svgFile(drawn)).text();
		const file = new DOMParser().parseFromString(text, "image/svg+xml");
		assert.equal(file.querySelector("parsererror"), null);
		const tags = new Set([...file.querySelectorAll("*")].map(({ localName }) => localName));
		for (const tag of ["script", "img", "a", "foreignObject", "image"]) assert.ok(!tags.has(tag), tag);
		assert.ok(
			![...file.querySelectorAll("*")].some((one) => [...one.attributes].some(({ name }) => /^on/i.test(name))),
		);
		assert.ok(file.documentElement.textContent.includes(names[1]!));
	}
	const sheet = services(things, WORDS);
	const picture = await createImageBitmap(await pngFile(draw(sheet, wideScene(sheet.plan), paint)));
	assert.deepEqual([picture.width, picture.height], [3840, 2160]);
});
