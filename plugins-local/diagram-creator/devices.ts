// The drawn devices of the plugin, 40 units wide and high: a small picture of what a thing is, in the same light.

import type { Drawn } from "./draw.ts";

const [BODY, RIM, DARK, GLASS, LED] = ["#e8edf5", "#8b9ab3", "#5a6881", "#26344f", "#3b9cff"];

const shape = (tag: string, attrs: Drawn["attrs"]): Drawn => ({ tag, attrs, children: [] });
const box = (x: number, y: number, width: number, height: number, rx: number, fill = BODY, stroke = RIM) =>
	shape("rect", { x, y, width, height, rx, fill, stroke, "stroke-width": 1.2 });
const flat = (x: number, y: number, width: number, height: number, fill: string, rx = 0.8) =>
	shape("rect", { x, y, width, height, rx, fill });
const dot = (cx: number, cy: number, r: number, fill: string) => shape("circle", { cx, cy, r, fill });
const line = (d: string, stroke = DARK, width = 1.6) =>
	shape("path", {
		d,
		fill: "none",
		stroke,
		"stroke-width": width,
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
	});

const ROUTER = [
	box(2, 13, 36, 14, 3),
	flat(6, 17, 9, 6, GLASS, 1.4),
	dot(20, 20, 1.4, LED),
	...[24, 28, 32].map((x) => flat(x, 18, 3, 4, DARK)),
];
const SWITCH = [
	box(2, 13, 36, 14, 2.4),
	...[7, 12, 17, 22, 27].flatMap((x) => [flat(x, 16, 3.4, 3, DARK), flat(x, 21, 3.4, 3, DARK)]),
	dot(34, 20, 1.3, LED),
];
const POINT = [
	shape("ellipse", { cx: 20, cy: 20, rx: 16, ry: 15, fill: BODY, stroke: RIM, "stroke-width": 1.2 }),
	shape("circle", { cx: 20, cy: 20, r: 7.5, fill: "none", stroke: LED, "stroke-width": 1.6 }),
	dot(20, 20, 2, RIM),
];
const CAMERA = [
	line("M12 26v8M6 35h12", RIM, 2.6),
	shape("path", { d: "M5 12h22a6 6 0 0 1 0 14H5z", fill: BODY, stroke: RIM, "stroke-width": 1.2 }),
	box(26, 10, 9, 18, 4.5, GLASS, DARK),
	dot(30.5, 19, 2.6, "#5b6f94"),
	dot(31.4, 17.9, 0.9, "#ffffff"),
];
const SERVER = [4, 15, 26].flatMap((y) => [
	box(4, y, 32, 9.5, 2),
	flat(8, y + 3.6, 13, 2.2, DARK),
	dot(29, y + 4.7, 1.2, LED),
	dot(32.4, y + 4.7, 1.2, "#34c78a"),
]);
const STORAGE = [
	box(7, 3, 26, 34, 3, GLASS, DARK),
	box(10, 7, 9, 23, 1.4, "#3a4a69", "#51648a"),
	box(21, 7, 9, 23, 1.4, "#3a4a69", "#51648a"),
	dot(12, 33.4, 1.1, LED),
	dot(16, 33.4, 1.1, "#34c78a"),
];
const CARD = [
	flat(2, 8, 2.4, 25, RIM),
	box(4, 10, 34, 18, 2.6, GLASS, DARK),
	...[13, 28].flatMap((cx) => [
		dot(cx, 19, 6.4, "#3a4a69"),
		line(`M${cx - 4} 19h8M${cx} 15v8M${cx - 3} 16l6 6M${cx + 3} 16l-6 6`, "#7f92b8", 1.1),
	]),
	flat(11, 28.6, 14, 3, "#d9a441"),
];
const TV = [
	box(2, 7, 36, 22, 1.8, GLASS, DARK),
	shape("path", { d: "M4 9h20l-9 18H4z", fill: "#3a4a69" }),
	line("M12 33h16M20 29v4", RIM, 2),
];
const STREAMER = [box(3, 16, 34, 9, 4.5, GLASS, DARK), flat(8, 19.6, 13, 1.8, "#76b900"), dot(32, 20.5, 1.1, LED)];
const PHONE = [box(11, 2, 18, 36, 4, GLASS, DARK), flat(13, 5, 14, 30, "#3f63a8", 2.4), flat(17, 6.4, 6, 1.6, GLASS)];
const TABLET = [box(6, 3, 28, 34, 3.4, GLASS, DARK), flat(8.6, 6, 22.8, 28, "#3f63a8", 1.6)];
const WATCH = [flat(14, 2, 12, 36, RIM, 3), box(10, 10, 20, 20, 5, GLASS, DARK), line("M20 15v5l3 2", "#ffffff", 1.6)];
const LAPTOP = [
	box(7, 7, 26, 18, 2, GLASS, DARK),
	flat(9, 9, 22, 14, "#3f63a8", 0.8),
	shape("path", { d: "M3 27h34l-2 4H5z", fill: BODY, stroke: RIM, "stroke-width": 1.2 }),
];
const DESKTOP = [
	box(3, 5, 25, 18, 2, GLASS, DARK),
	flat(5, 7, 21, 14, "#3f63a8", 0.8),
	line("M11 28h9M15.5 23v5", RIM, 2),
	box(30, 5, 8, 27, 1.6),
	dot(34, 9, 1.1, LED),
];
const SPEAKER = [box(9, 3, 22, 34, 6), dot(20, 24, 7, DARK), dot(20, 24, 3, GLASS), dot(20, 10.5, 2.8, DARK)];
const PRINTER = [
	box(11, 4, 18, 11, 1),
	box(4, 13, 32, 15, 3),
	box(10, 23, 20, 12, 1, "#ffffff"),
	dot(31, 17.5, 1.2, LED),
];
const CONSOLE = [
	box(8, 10, 24, 20, 1, GLASS, DARK),
	flat(2, 10, 7, 20, "#2aa7c9", 3.5),
	flat(31, 10, 7, 20, "#e0503f", 3.5),
	dot(5.5, 15, 1.5, "#ffffff"),
	dot(34.5, 24, 1.5, "#ffffff"),
];
const HUB = [
	box(6, 10, 28, 20, 7),
	shape("circle", { cx: 20, cy: 20, r: 5.5, fill: "none", stroke: LED, "stroke-width": 1.6 }),
	dot(20, 20, 1.5, DARK),
];
const BULB = [
	shape("path", {
		d: "M20 4a11 11 0 0 0-6 20v4h12v-4a11 11 0 0 0-6-20z",
		fill: "#ffd97a",
		stroke: "#d9a441",
		"stroke-width": 1.2,
	}),
	flat(15, 29.5, 10, 2.2, RIM),
	flat(16.5, 33, 7, 2.2, RIM),
];
const APPLIANCE = [box(8, 3, 24, 34, 3), flat(12, 7, 16, 3, DARK), dot(20, 23, 7, GLASS), dot(20, 23, 4.5, "#51648a")];

const WORLD = [
	shape("circle", { cx: 20, cy: 20, r: 16, fill: "#e3eeff", stroke: "#2f6fe4", "stroke-width": 2 }),
	line("M4 20h32M20 4c9 8 9 24 0 32M20 4c-9 8-9 24 0 32M6.5 12h27M6.5 28h27", "#2f6fe4", 1.6),
];

/** The device of each kind that is a thing to touch, and the world outside. */
export const DEVICES: ReadonlyMap<string, readonly Drawn[]> = new Map([
	["Internet", WORLD],
	["Gateway", ROUTER],
	["Switch", SWITCH],
	["Access point", POINT],
	["Camera", CAMERA],
	["Server", SERVER],
	["Storage", STORAGE],
	["Part", CARD],
	["TV", TV],
	["Streaming box", STREAMER],
	["Phone", PHONE],
	["Tablet", TABLET],
	["Watch", WATCH],
	["Laptop", LAPTOP],
	["Desktop", DESKTOP],
	["Speaker", SPEAKER],
	["Printer", PRINTER],
	["Game console", CONSOLE],
	["Smart home hub", HUB],
	["Smart home device", BULB],
	["Appliance", APPLIANCE],
]);
