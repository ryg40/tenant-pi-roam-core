// The promise of "Hide names and addresses": no text that a person typed is in the drawing, on any level.

import assert from "node:assert/strict";
import { it } from "node:test";
import { type Drawn, draw } from "../draw.ts";
import { wideScene } from "../layout.ts";
import { type Sheet, subjectsOf } from "../plan.ts";
import { canShow, LEVELS_OF, sheetOf, TEMPLATES } from "../templates.ts";
import { type Thing, withoutNames } from "../things.ts";
import { WORDS } from "./words.ts";

/** A record with its own name in each field that a person can type. */
const typed = (id: number, name: string, more: Partial<Thing>): Thing => ({
	id: String(id),
	name,
	kind: `Odd kind of ${name}`,
	group: `${name}'s group`,
	address: `192.0.2.${id}`,
	network: `${name} Wi-Fi`,
	port: `Desk of ${name}`,
	model: `Tower of ${name}`,
	system: `vault.${name}.example/os:1`,
	cpu: `Ryzen of ${name}`,
	memory: `64 GB from ${name}`,
	storage: `${name} backups`,
	role: `Holds the photos of ${name} in the attic`,
	logo: undefined,
	isAccelerator: false,
	runsOn: [],
	connectedTo: [],
	...more,
});

/** Each name stands on one record only, so a leak from any of them is seen. */
const THINGS: readonly Thing[] = [
	typed(1, "Zeus", { kind: "Server", group: "Compute Platform", storage: "2 TB of Zeus" }),
	typed(2, "Annika", { kind: "Phone", connectedTo: ["1"] }),
	typed(3, "Rita", { kind: "Part", group: "Other", runsOn: ["1"] }),
	typed(4, "Sam", { kind: "Container", runsOn: ["1"], storage: "8 TB at 2001:db8::7 TB" }),
	// The name begins with another product than that of the logo.
	typed(5, "Immich of Jo", { kind: "App", runsOn: ["4"], logo: "docker" }),
	typed(6, "02:00:00:00:00:01", { runsOn: ["1"], connectedTo: ["1", "2"] }),
	typed(7, "Otto", { kind: "Gateway" }),
	typed(8, "Petra", { kind: "Switch", connectedTo: ["7"] }),
	typed(9, "Quentin", { kind: "Camera", connectedTo: ["8"] }),
	typed(10, "Ulla", { kind: "Storage", group: "Backup", connectedTo: ["1"] }),
	typed(11, "Viktor", { kind: "App", group: "Access and Secrets", logo: "caddy", connectedTo: ["5"], runsOn: ["4"] }),
	typed(12, "Wanda", { kind: "Part", runsOn: ["1"], isAccelerator: true, logo: "nvidia" }),
	typed(13, "Yusuf", { kind: "Virtual machine", network: "" }),
];

/** Each of these texts names somebody, something or a place. */
const SECRET = [
	...["zeus", "annika", "rita", "sam", "immich", "jo", "02:00:"],
	...["otto", "petra", "quentin", "ulla", "viktor", "wanda", "yusuf", "wi-fi", "desk"],
	...["attic", "192.0.2.", "2001:db8:", ".example", "odd kind"],
];

/** All texts of a drawing, with the names of what a person can press. */
const textsOf = ({ children, go }: Drawn): readonly string[] => [
	...(go === undefined ? [] : [go.name]),
	...children.flatMap((child) => (typeof child === "string" ? [child] : textsOf(child))),
];

/** A short label has about its real width. A long text has no more than that, so none is cut. */
const measure = (text: string) => Math.min(text.length, 6) * 7;

const drawnText = (sheet: Sheet) =>
	textsOf(draw(sheet, wideScene(sheet.plan), { theme: "light", measure, legend: { network: "", runs: "" } })).join(
		"\n",
	);

it("draws no name, person, place or address in any template on any level", () => {
	const words = { title: "Architecture", thing: "Thing", group: "Group", network: "Network" };
	const hidden = withoutNames({ title: "Home of Annika", shown: THINGS, all: THINGS }, words);
	const subjects = subjectsOf(hidden).map(({ subject }) => subject);
	assert.deepEqual(new Set(subjects.map(({ kind }) => kind)), new Set(["cluster", "host"]));
	const things = hidden;
	const cards = sheetOf({ things, template: "all", level: "services", subject: undefined }, WORDS)!;
	assert.ok(drawnText(cards).includes("2 TB"), "the storage of the host is not there");
	assert.ok(drawnText(cards).includes("Docker"), "the app has not the name of its logo");
	const sheets = TEMPLATES.flatMap((template) =>
		LEVELS_OF[template].flatMap((level): readonly Sheet[] => {
			const wanted = level === "detail" ? subjects.filter((subject) => canShow(template, subject)) : [undefined];
			return wanted.map((subject) => sheetOf({ things, template, level, subject }, WORDS)!);
		}),
	);
	assert.ok(!sheets.includes(undefined!), "each template shows something of these records");
	for (const sheet of sheets) {
		const text = drawnText(sheet).toLowerCase();
		for (const secret of SECRET) assert.ok(!text.includes(secret), `${secret} is left in ${text}`);
	}
});
