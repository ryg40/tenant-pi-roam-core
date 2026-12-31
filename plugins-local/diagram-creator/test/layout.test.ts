// The promise of the layout: with few and with many records no card lies over another one, each is inside its panel and
// the drawing, and no line runs through a panel.

import assert from "node:assert/strict";
import { it } from "node:test";
import { EXAMPLE } from "../example.ts";
import { type Box, type Line, type Scene, tallScene, wideScene } from "../layout.ts";
import { type Level, overview, services } from "../plan.ts";
import { sheetOf, TEMPLATES, type Template } from "../templates.ts";
import { GROUPS, KINDS, PLATFORM, type Thing, type Things } from "../things.ts";
import { WORDS } from "./words.ts";

/** `count` invented records over all groups, in very unequal numbers, on two hosts and one gateway. */
function many(count: number): Things {
	const all = Array.from({ length: count }, (_, at) => {
		const group = at < 2 ? PLATFORM : GROUPS[Math.floor((((at * 7919) % 97) / 97) ** 2 * GROUPS.length)]!;
		return {
			...EXAMPLE.all[0]!,
			id: `t${at}`,
			name: `thing ${at}`,
			group,
			kind: at < 2 ? "Server" : KINDS[at % KINDS.length]!,
			runsOn: at < 2 ? [] : [`t${at % 2}`],
			connectedTo: at === 2 ? [] : ["t2"],
		};
	});
	const placed = all.map((thing) => (thing.id === "t2" ? { ...thing, group: GROUPS[0] } : thing));
	return { title: "Many", shown: placed, all: placed };
}

const inside = (a: Box, b: Box) =>
	a.x >= b.x - 0.01 &&
	a.y >= b.y - 0.01 &&
	a.x + a.width <= b.x + b.width + 0.01 &&
	a.y + a.height <= b.y + b.height + 0.01;
const apart = (a: Box, b: Box) =>
	a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

const canvasOf = ({ width, height }: Scene) => ({ x: 0, y: 0, width, height });

/** Each panel is in the drawing and each card in its panel, and none lies over another one. */
function assertApart(scene: Scene) {
	for (const [at, panel] of scene.panels.entries()) {
		assert.ok(inside(panel, canvasOf(scene)), `${panel.cluster.id} is in the drawing`);
		for (const other of scene.panels.slice(at + 1))
			assert.ok(apart(panel, other), `${panel.cluster.id} and ${other.cluster.id}`);
		const specs = panel.layers?.flatMap((layer) => layer.specs ?? []) ?? [];
		const cards = [...panel.hosts, ...panel.cards, ...specs];
		for (const [n, card] of cards.entries()) {
			assert.ok(inside(card, panel), `a card is in ${panel.cluster.id}`);
			for (const other of cards.slice(n + 1)) assert.ok(apart(card, other), `two cards in ${panel.cluster.id}`);
		}
	}
}

/** The straight pieces of a line, one unit shorter at each end: a line ends at the edge of its panel or card. */
const piecesOf = ({ points }: Line): readonly Box[] =>
	points.slice(1).map(([x, y], n) => {
		const [px, py] = points[n]!;
		assert.ok(Math.abs(x - px) < 0.01 || Math.abs(y - py) < 0.01, "each piece is straight along an axis");
		const isFlat = Math.abs(y - py) < 0.01;
		return {
			x: Math.min(x, px) + (isFlat ? 1 : 0),
			y: Math.min(y, py) + (isFlat ? 0 : 1),
			width: Math.max(0, Math.abs(x - px) - 2),
			height: Math.max(0, Math.abs(y - py) - 2),
		};
	});

for (const [name, things] of [
	["5 records", many(5)],
	["the example", EXAMPLE],
	["300 records", many(300)],
] as const)
	it(`keeps everything apart with ${name}`, () => {
		for (const level of [overview, services]) {
			const { plan } = level(things, WORDS);
			const scene = wideScene(plan);
			assert.ok(Math.abs(scene.width / scene.height - 16 / 9) < 0.001, "16:9");
			assertApart(scene);
			assert.ok(scene.lines.length > 0);
			for (const line of scene.lines.flatMap(piecesOf)) {
				assert.ok(inside(line, canvasOf(scene)));
				for (const panel of scene.panels) assert.ok(apart(line, panel), `a line runs through ${panel.cluster.id}`);
			}
		}
	});

/** `count` invented records with links, networks and hosts of all kinds, also some that make no sense. */
function mixed(count: number, seed: number): Things {
	let state = seed;
	const next = (below: number) => {
		state = (state * 48271) % 2147483647;
		return state % below;
	};
	const kinds = ["App", "App", "Container", "Camera", "Phone", "Server", "Switch", "Part", "Gateway", ...KINDS];
	const all = Array.from({ length: count }, (_, at): Thing => {
		const some = (chance: number) => (next(100) < chance ? [`m${next(count)}`] : []);
		return {
			...EXAMPLE.all[0]!,
			id: `m${at}`,
			name: `thing ${at}`,
			group: GROUPS[next(GROUPS.length)]!,
			kind: kinds[next(kinds.length)]!,
			runsOn: some(60),
			connectedTo: [...some(60), ...some(10)],
			network: next(3) === 0 ? `net ${next(4)}` : "",
			port: next(2) === 0 ? String(next(48)) : "",
			cpu: next(2) === 0 ? "Processor" : "",
			logo: next(3) === 0 ? "caddy" : undefined,
			isAccelerator: next(2) === 0,
		};
	});
	return { title: "Mixed", shown: all, all };
}

const SIZES = [0, 1, 5, 46, 300] as const;
const CASES = [
	["the example", EXAMPLE] as const,
	...SIZES.map((count) => [`${count} records in unequal groups`, many(count)] as const),
	...SIZES.flatMap((count) =>
		Array.from({ length: count > 46 ? 3 : 25 }, (_, seed) => {
			return [`${count} mixed records (${seed + 1})`, mixed(count, seed + 1)] as const;
		}),
	),
];

for (const template of TEMPLATES.filter((one) => one !== "all"))
	it(`keeps everything apart in the template ${template}, with no line over a card or a panel on its way`, () => {
		let drawn = 0;
		for (const [name, things] of CASES)
			for (const level of ["overview", "services"] as const) {
				const sheet = sheetOf({ things, template, level, subject: undefined }, WORDS);
				if (things.shown.length === 0) assert.equal(sheet, undefined);
				if (sheet === undefined) continue;
				drawn++;
				try {
					const scene = wideScene(sheet.plan);
					assert.ok(Math.abs(scene.width / scene.height - 16 / 9) < 0.001, "16:9");
					assertApart(scene);
					assertApart(tallScene(sheet.plan));
					for (const line of scene.lines) {
						const ends = [line.points[0]!, line.points.at(-1)!];
						for (const piece of piecesOf(line)) {
							assert.ok(inside(piece, canvasOf(scene)), "a line is in the drawing");
							for (const panel of scene.panels) {
								for (const card of [...panel.hosts, ...panel.cards])
									assert.ok(apart(piece, card), `a line runs over a card in ${panel.cluster.id}`);
								const near = {
									x: panel.x - 1,
									y: panel.y - 1,
									width: panel.width + 2,
									height: panel.height + 2,
								};
								const isEnd = ends.some(([x, y]) => inside({ x, y, width: 0, height: 0 }, near));
								if (!isEnd) assert.ok(apart(piece, panel), `a line runs through ${panel.cluster.id}`);
							}
						}
					}
				} catch (error) {
					throw new Error(`${name}, ${level}: ${error instanceof Error ? error.message : ""}`, { cause: error });
				}
			}
		assert.ok(drawn > 50);
	});

it("draws a line for a recorded link only, and says so where there is none", () => {
	const base = { ...EXAMPLE.all[0]!, network: "", port: "", runsOn: [], connectedTo: [] };
	const all: readonly Thing[] = [
		{ ...base, id: "gateway", kind: "Gateway" },
		{ ...base, id: "switch", kind: "Switch", connectedTo: ["gateway"] },
		{ ...base, id: "linked", kind: "Camera", connectedTo: ["switch"] },
		{ ...base, id: "loose", kind: "Camera" },
		{ ...base, id: "named", kind: "Phone", network: "Guests" },
	];
	const things = { title: "Few", shown: all, all };
	const { plan } = sheetOf({ things, template: "network", level: "services", subject: undefined }, WORDS)!;
	assert.deepEqual(
		plan.path!.singles.map(({ from, to }) => `${from} ${to}`).filter((tie) => !tie.startsWith("path:")),
		["gateway switch", "switch linked"],
	);
	assert.deepEqual(
		plan.below.map(({ title, cards }) => [title, ...cards.map(({ id }) => id)]),
		[
			[`${WORDS.network}: Guests`, "named"],
			[WORDS.noConnection, "loose"],
		],
	);
});

const bareThing = { ...EXAMPLE.all[0]!, network: "", port: "", runsOn: [], connectedTo: [] };
const planOf = (template: Template, shown: readonly Thing[], all = shown, level: Level = "services") =>
	sheetOf({ things: { title: "Few", shown, all }, template, level, subject: undefined }, WORDS)!.plan;

it("leads a line to the linked gateway only, and from the linked gateway only", () => {
	const thing = (id: string, kind: string, group: string, ...connectedTo: readonly string[]): Thing => ({
		...{ ...bareThing, id, name: id, kind, group, connectedTo },
	});
	const all = [
		thing("first", "Gateway", "Network Infrastructure"),
		thing("behind", "Gateway", "Network Infrastructure", "first"),
		thing("switch", "Switch", "Network Infrastructure", "first"),
		thing("camera", "Camera", "Security Cameras", "behind"),
		// More things than single lines, so that the lines of the groups are drawn at both levels.
		...Array.from({ length: 12 }, (_, at) => thing(`phone ${at}`, "Phone", "Consumer Devices", "switch")),
	];
	for (const level of ["overview", "services"] as const) {
		const { panels, lines } = wideScene(planOf("network", all, all, level));
		const at = ([x, y]: readonly [number, number]) => {
			const near = (box: Box) =>
				inside({ x, y, width: 0, height: 0 }, { ...box, x: box.x - 1, width: box.width + 2 });
			for (const panel of panels) {
				const card = [...panel.hosts, ...panel.cards].find(near)?.card.title;
				if (panel.cluster.isBare ? card !== undefined : near(panel)) return card ?? panel.cluster.title;
			}
			return "nothing";
		};
		const ends = new Set(lines.map(({ points }) => `${at(points[0]!)} > ${at(points.at(-1)!)}`));
		const expected = [`${WORDS.internet} > first`, `first > ${WORDS.gear}`, "behind > Security Cameras"];
		assert.deepEqual(ends, new Set([...expected, `${WORDS.gear} > Consumer Devices`]), level);
	}
});

it("knows a link from both of its ends, and names a device that is not in the view", () => {
	const camera: Thing = { ...bareThing, id: "camera", kind: "Camera", group: "Security Cameras", network: "LAN" };
	const device = { ...bareThing, id: "switch", name: "far switch", kind: "Switch" };
	const reversed = planOf("network", [{ ...device, connectedTo: ["camera"] }, camera]);
	assert.deepEqual(reversed.path!.singles, [{ from: "switch", to: "camera" }]);
	assert.deepEqual(reversed.below, []);

	const linked: Thing = { ...camera, connectedTo: ["switch"] };
	const filtered = planOf("network", [linked], [linked, device]);
	assert.ok(filtered.above[0]!.cards[0]!.chips.join().includes("far switch"));

	const outside = planOf("network", [camera], [{ ...device, connectedTo: ["camera"] }, camera]);
	assert.deepEqual(outside.below, []);
	assert.ok(outside.above[0]!.cards[0]!.chips.join().includes("far switch"));

	// An app with a link to its database has a connection, and so has the database.
	const base: Thing = { ...bareThing, id: "base", kind: "Database", group: "Other" };
	const app: Thing = { ...bareThing, id: "app", kind: "App", group: "Other", connectedTo: ["base"] };
	assert.deepEqual(planOf("network", [app, base]).below, []);
});

it("draws a line in Services also for an app that runs on the way in", () => {
	const door: Thing = { ...bareThing, id: "door", kind: "App", group: "Network Infrastructure" };
	const app: Thing = { ...bareThing, id: "app", kind: "App", group: "Other", runsOn: ["door"] };
	assert.equal(wideScene(planOf("services", [door, app])).lines.length, 1);
});

it("draws a dense net, where each device is linked to each other one", () => {
	const ids = Array.from({ length: 40 }, (_, at) => `mesh ${at}`);
	const base = { ...EXAMPLE.all[0]!, runsOn: [], connectedTo: [] };
	const all = [
		{ ...base, id: "gateway", group: GROUPS[0] },
		{ ...base, id: "camera", group: "Security Cameras", connectedTo: ["gateway"] },
		...ids.map((id) => ({ ...base, id, group: "Smart Home", connectedTo: ids.filter((other) => other !== id) })),
	];
	const { plan } = services({ title: "Net", shown: all, all }, WORDS);
	assert.deepEqual(
		plan.links.map(({ to }) => to),
		["Security Cameras"],
	);
});
