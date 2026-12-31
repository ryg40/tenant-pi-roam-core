// The drawing of a diagram as a tree of SVG elements with plain values. The page and the export make the elements from it;
// nobody puts text together, so a name in a table stays text.

import { DEVICES } from "./devices.ts";
import type { Box, Card, Cluster, LayerPlace, Line, Panel, Scene, SpecsPlace, Subject } from "./layout.ts";
import { LOGOS } from "./logos.ts";
import { accentOf, LOOKS, type Look, type Theme } from "./look.ts";
import type { Sheet } from "./plan.ts";

/** One SVG element. `go`: where a press on it leads, and its name for a person who does not see it. */
export type Drawn = {
	readonly tag: string;
	readonly attrs: Readonly<Record<string, string | number>>;
	readonly children: readonly (Drawn | string)[];
	readonly go?: { readonly subject: Subject; readonly name: string };
};

const SANS = "'Niphra Sans', 'Inter', 'Segoe UI', system-ui, sans-serif";
const MONO = "'Niphra Mono', 'JetBrains Mono', 'SF Mono', Consolas, monospace";

/** The width of a text in a CSS font. */
export type Measure = (text: string, font: string) => number;

type Style = { readonly size: number; readonly weight: number; readonly fill: string; readonly isCode?: boolean };

/** What every part of the drawing needs. */
type Pen = {
	readonly look: Look;
	readonly theme: Theme;
	readonly measure: Measure;
	/** The colour of the cluster: a letter tile has it. */
	readonly accent: string;
	/** Whether cards of this drawing, and of this panel, have chips below their two lines. */
	readonly hasChips: boolean;
	readonly isChipped: boolean;
};

const node = (tag: string, attrs: Drawn["attrs"], ...children: readonly (Drawn | string)[]): Drawn => ({
	tag,
	attrs,
	children,
});

const rect = ({ x, y, width, height }: Box, rx: number, fill: string, more: Drawn["attrs"] = {}) =>
	node("rect", { x: round(x), y: round(y), width: round(width), height: round(height), rx, fill, ...more });

const round = (value: number) => Math.round(value * 100) / 100;

const fontOf = ({ size, weight, isCode }: Style) => `${weight} ${size}px ${isCode ? MONO : SANS}`;

/** `text` on one line, cut with an ellipsis where it is wider than `width`. */
function text(pen: Pen, value: string, x: number, y: number, width: number, style: Style): Drawn {
	return node(
		"text",
		{
			x: round(x),
			y: round(y),
			"font-family": style.isCode ? MONO : SANS,
			"font-size": round(style.size),
			"font-weight": style.weight,
			fill: style.fill,
		},
		cut(pen, value, width, style),
	);
}

/** `style`, up to 3 units smaller where the text needs it. */
function fitting({ measure }: Pen, value: string, width: number, style: Style): Style {
	const wide = measure(value, fontOf(style));
	const size = Math.floor(((style.size * width) / wide) * 10) / 10;
	return wide <= width ? style : { ...style, size: Math.max(style.size - 3, size) };
}

function cut({ measure }: Pen, value: string, width: number, style: Style): string {
	const font = fontOf(style);
	if (measure(value, font) <= width) return value;
	const letters = [...value];
	let [fits, not] = [0, letters.length];
	while (not - fits > 1) {
		const middle = (fits + not) >> 1;
		if (
			measure(
				`${letters
					.slice(0, middle)
					.join("")
					.replace(/[\s·]+$/, "")}…`,
				font,
			) <= width
		)
			fits = middle;
		else not = middle;
	}
	return `${letters
		.slice(0, fits)
		.join("")
		.replace(/[\s·]+$/, "")}…`;
}

/** The whole drawing. `legend`: the names of the two kinds of lines. */
export function draw(
	{ title, subtitle }: Sheet,
	scene: Scene,
	{
		theme,
		measure,
		legend,
	}: Pick<Pen, "theme" | "measure"> & { readonly legend: Readonly<Record<Line["kind"], string>> },
): Drawn {
	const look = LOOKS[theme];
	const hasChips = scene.panels.some(({ cards }) => cards.some(({ card }) => card.chips.length > 0));
	const pen: Pen = { look, theme, measure, accent: look.ink, hasChips, isChipped: false };
	const { width, height, margin, scale } = scene;
	const isTall = height > width;
	const kinds = (["network", "runs"] as const).filter((kind) => scene.lines.some((line) => line.kind === kind));
	const titleStyle = { size: (isTall ? 26 : 38) * scale, weight: 700, fill: look.ink };
	const legendWidth = (kinds.length === 0 ? 0 : 330) * scale;
	const room = width - 2 * margin - legendWidth;
	return node(
		"svg",
		{
			xmlns: "http://www.w3.org/2000/svg",
			viewBox: `0 0 ${round(width)} ${round(height)}`,
			width: round(width),
			height: round(height),
		},
		node(
			"defs",
			{},
			node(
				"linearGradient",
				{ id: "dc-ground", x1: 0, y1: 0, x2: theme === "light" ? 1 : 0, y2: 1 },
				node("stop", { offset: 0.35, "stop-color": look.ground[0] }),
				node("stop", { offset: 1, "stop-color": look.ground[1] }),
			),
			node(
				"filter",
				{ id: "dc-shadow", x: "-2%", y: "-2%", width: "104%", height: "106%" },
				node("feDropShadow", { dx: 0, dy: 1, stdDeviation: 1, "flood-color": "#1b2a4a", "flood-opacity": 0.08 }),
				node("feDropShadow", { dx: 0, dy: 5, stdDeviation: 7, "flood-color": "#1b2a4a", "flood-opacity": 0.08 }),
			),
		),
		rect({ x: 0, y: 0, width, height }, 0, "url(#dc-ground)"),
		text(pen, title, margin, (isTall ? 40 : 56) * scale, room, titleStyle),
		text(pen, subtitle, margin, (isTall ? 62 : 80) * scale, room, {
			size: (isTall ? 13 : 15) * scale,
			weight: 400,
			fill: look.quiet,
		}),
		...kinds.flatMap((kind, at) => {
			const x = width - margin - legendWidth + (20 + (at + (2 - kinds.length)) * 155) * scale;
			return [
				node("path", {
					d: `M${round(x)} ${round(51 * scale)}h${round(34 * scale)}`,
					stroke: look[kind],
					"stroke-width": round(3 * scale),
					"stroke-linecap": "round",
				}),
				text(pen, legend[kind], x + 44 * scale, 56 * scale, 105 * scale, {
					size: 14 * scale,
					weight: 500,
					fill: look.quiet,
				}),
			];
		}),
		...scene.panels.map((panel) => panelOf({ ...pen, accent: accentOf(panel.cluster.look)[theme] }, panel)),
		...linesOf(pen, scene.lines),
	);
}

function panelOf(pen: Pen, panel: Panel): Drawn {
	const { cluster } = panel;
	const isLight = pen.theme === "light";
	const drawn = cluster.isBare
		? []
		: cluster.stack === undefined
			? titledPanel(pen, panel)
			: stackPanel(pen, panel, cluster.stack.head);
	const cards = [...panel.hosts, ...panel.cards];
	const isChipped = panel.cards.some(({ card }) => card.chips.length > 0);
	const backs = cards.map((card) =>
		rect(card, 9, pen.look.card, isLight ? {} : { stroke: pen.look.cardEdge, "stroke-width": 1 }),
	);
	const all = [
		...(cluster.go === undefined
			? drawn
			: [{ ...node("g", {}, ...drawn), go: { subject: cluster.go, name: cluster.title } }]),
		...(backs.length === 0
			? []
			: [node("g", { "pointer-events": "none", ...(isLight ? { filter: "url(#dc-shadow)" } : {}) }, ...backs)]),
		...panel.hosts.map((place) => pressable(place, hostOf(pen, place, place.card))),
		...panel.cards.map((place) => pressable(place, cardOf({ ...pen, isChipped }, place, place.card))),
	];
	return node("g", {}, ...all);
}

/** The ground of a panel in the colour of its cluster. */
function groundOf({ look, theme }: Pen, panel: Panel, color: string): readonly Drawn[] {
	const { x, y, width, height } = panel;
	return theme === "light"
		? [
				rect(panel, 14, look.panel),
				rect(panel, 14, color, {
					"fill-opacity": 0.06,
					stroke: color,
					"stroke-opacity": 0.24,
					"stroke-width": 1,
				}),
			]
		: [
				rect(panel, 12, color),
				rect({ x, y: y + 3, width, height: height - 3 }, 11, look.panel, {
					stroke: look.edge,
					"stroke-width": 1,
				}),
			];
}

/** A panel with its title, its icon and its number. */
function titledPanel(pen: Pen, panel: Panel): readonly Drawn[] {
	const { look, theme } = pen;
	const { cluster, x, y, width } = panel;
	const accent = accentOf(cluster.look);
	const color = accent[theme];
	const isLight = theme === "light";
	const count = String(cluster.count);
	const room = width - (isLight ? 96 : 76);
	const titleStyle = fitting(pen, cluster.title, room, {
		size: 16,
		weight: 650,
		fill: isLight ? "#ffffff" : look.ink,
	});
	const name = cut(pen, cluster.title, room, titleStyle);
	const nameWidth = pen.measure(name, fontOf(titleStyle));
	const icon = node("path", {
		d: accent.icon,
		transform: `translate(${round(x + (isLight ? 27 : 16))} ${round(y + 18)}) scale(0.75)`,
		fill: "none",
		stroke: isLight ? "#ffffff" : color,
		"stroke-width": 2,
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
	});
	const nameX = x + (isLight ? 52 : 42);
	return [
		...groundOf(pen, panel, color),
		...(isLight ? [rect({ x: x + 16, y: y + 12, width: nameWidth + 50, height: 30 }, 15, color)] : []),
		icon,
		text(pen, name, nameX, y + 32.5, width, titleStyle),
		// In the level Overview the number stands large in the panel.
		...(cluster.sum === undefined
			? [
					text(pen, count, nameX + nameWidth + (isLight ? 24 : 12), y + 32.5, 60, {
						...{ size: 14, weight: 600 },
						fill: isLight ? color : look.quiet,
					}),
				]
			: [sumOf(pen, cluster, panel, color)]),
	];
}

/** A tall panel: the host as its head, and the titles and figures of its layers. */
function stackPanel(pen: Pen, panel: Panel, head: Card): readonly Drawn[] {
	const { look, theme } = pen;
	const { cluster, layers, sum, x, y, width } = panel;
	const color = accentOf(cluster.look)[theme];
	const room = width - 78 - 78;
	const name = fitting(pen, head.title, room, { size: 21, weight: 650, fill: look.ink });
	const hasSecond = head.code !== "" || head.note !== "";
	return [
		...groundOf(pen, panel, color),
		tileOf(pen, head, { x: x + 16, y: y + 18, width: 48, height: 48 }),
		text(pen, head.title, x + 78, y + (hasSecond ? 39 : 49), room, name),
		...secondLine(pen, head, x + 78, y + 60, room),
		deviceAt(theme, DEVICES.get(head.kind) ?? DEVICES.get("Server")!, x + width - 66, y + 17, 50),
		node("path", {
			d: `M${round(x + 16)} ${round(y + 79.5)}H${round(x + width - 16)}`,
			stroke: theme === "light" ? color : look.edge,
			...(theme === "light" ? { "stroke-opacity": 0.24 } : {}),
		}),
		...(sum === undefined ? [] : [sumOf(pen, cluster, sum, color)]),
		...layers!.flatMap((layer) => layerOf(pen, layer, x + 16, width - 32)),
	];
}

function layerOf(pen: Pen, { title, y, specs }: LayerPlace, x: number, width: number): readonly Drawn[] {
	return [
		text(pen, title, x, y + 16, width, { size: 13, weight: 600, fill: pen.look.quiet }),
		...(specs === undefined ? [] : specsOf(pen, specs)),
	];
}

/** Figures side by side on one strip: the name small above the value. */
function specsOf(pen: Pen, box: SpecsPlace): readonly Drawn[] {
	const { look } = pen;
	const { values, x, y, width, height } = box;
	// A long processor name gets more room than an amount.
	const parts = values.map(([, value]) => Math.max(0.75, Math.min(1.5, value.length / 12)));
	const sum = parts.reduce((all, one) => all + one, 0);
	let left = x;
	return [
		rect(box, 9, look.chip, { stroke: look.chipEdge }),
		...values.flatMap(([name, value], at) => {
			const [start, wide] = [left, (width * parts[at]!) / sum];
			left += wide;
			const style = fitting(pen, value, wide - 22, { size: 14, weight: 600, fill: look.ink });
			return [
				...(at === 0
					? []
					: [
							node("path", {
								d: `M${round(start)} ${round(y + 11)}v${round(height - 22)}`,
								stroke: look.chipEdge,
							}),
						]),
				text(pen, name, start + 12, y + 20, wide - 22, { size: 11.5, weight: 400, fill: look.quiet }),
				text(pen, value, start + 12, y + 39, wide - 22, style),
			];
		}),
	];
}

/** A card that leads nowhere lets a press through to its cluster. */
const pressable = ({ card, ...box }: Box & { readonly card: Card }, drawn: Drawn): Drawn =>
	card.go === undefined
		? { ...drawn, attrs: { ...drawn.attrs, "pointer-events": "none" } }
		: {
				...node("g", {}, rect(box, 9, "#ffffff", { "fill-opacity": 0 }), drawn),
				go: { subject: card.go, name: card.title },
			};

/** The number of a cluster, what is in it, and its main logos. */
function sumOf(pen: Pen, cluster: Cluster, { x, y, width, height }: Box, color: string): Drawn {
	const { count } = cluster;
	const { note, cards } = cluster.sum!;
	const { look } = pen;
	const number: Style = { size: 40, weight: 700, fill: pen.theme === "light" ? color : look.ink };
	const wide = pen.measure(String(count), fontOf(number));
	const size = 44;
	const bottom = y + height - 18 - size;
	const middle = (y + 54 + bottom) / 2 + 12;
	const room = Math.floor((width - 32 + 8) / (size + 8));
	const shown = cards.length > room ? cards.slice(0, room - 1) : cards;
	const more = cards.length - shown.length;
	const tiles = shown.map((card, at) =>
		tileOf(pen, card, { x: x + 16 + at * (size + 8), y: bottom, width: size, height: size }),
	);
	return node(
		"g",
		{},
		text(pen, String(count), x + 16, middle, width, number),
		text(pen, note, x + 16 + wide + 14, middle - 3, width - 46 - wide, { size: 14, weight: 500, fill: look.quiet }),
		...tiles,
		...(more === 0
			? []
			: [
					text(pen, `+${more}`, x + 16 + shown.length * (size + 8) + 4, bottom + 28, 40, {
						...{ size: 15, weight: 600, fill: look.quiet },
					}),
				]),
	);
}

/** The logo of a thing on its tile, its drawn device, or its letter. */
function tileOf(pen: Pen, { logo, kind, title }: Card, box: Box): Drawn {
	const { look, theme } = pen;
	const { x, y, width } = box;
	const mark = logo === undefined ? undefined : LOGOS.get(logo);
	const back = (fill: string) => rect(box, round(width * 0.24), fill, { stroke: look.tileEdge });
	if (mark !== undefined) {
		const size = width * 0.62;
		const place = `translate(${round(x + (width - size) / 2)} ${round(y + (width - size) / 2)}) scale(${round(size / 24)})`;
		return node("g", {}, back(look.tile), node("path", { d: mark.path, fill: clear(mark.color), transform: place }));
	}
	const device = DEVICES.get(kind);
	if (device !== undefined)
		return node(
			"g",
			{},
			back(look.tile),
			deviceAt("light", device, x + width * 0.13, y + width * 0.13, width * 0.74),
		);
	const letter = [...title].find((one) => /[\p{L}\p{N}]/u.test(one))?.toUpperCase() ?? "?";
	const style: Style = { size: round(width * 0.5), weight: 700, fill: theme === "light" ? "#ffffff" : "#0d1422" };
	const wide = pen.measure(letter, fontOf(style));
	return node(
		"g",
		{},
		rect(box, round(width * 0.24), pen.accent),
		text(pen, letter, x + (width - wide) / 2, y + width * 0.675, width, style),
	);
}

/** A device at its place. On the dark ground a black one gets a light rim. */
function deviceAt(theme: Theme, device: readonly Drawn[], x: number, y: number, size: number): Drawn {
	const parts =
		theme === "light"
			? device
			: device.map((part) => (part.tag === "rect" && "stroke" in part.attrs ? rimmed(part) : part));
	return node("g", { transform: `translate(${round(x)} ${round(y)}) scale(${round(size / 40)})` }, ...parts);
}

const rimmed = (part: Drawn): Drawn => ({ ...part, attrs: { ...part.attrs, stroke: "#a9b7d1" } });

/** A colour that is seen on the light tile: a very bright one becomes ink. */
function clear(color: string): string {
	const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
	return 0.299 * r + 0.587 * g + 0.114 * b > 205 ? "#14203a" : color;
}

const titleOf = (look: Look): Style => ({ size: 16, weight: 600, fill: look.ink });

const noteOf = (look: Look): Style => ({ size: 13, weight: 400, fill: look.quiet });
const codeOf = (look: Look): Style => ({ size: 12, weight: 400, fill: look.quiet, isCode: true });

/** The title of a card and its second line. */
function linesOfText(pen: Pen, card: Card, x: number, middle: number, width: number): readonly Drawn[] {
	const { title } = card;
	const second = secondLine(pen, card, x, middle + 15, width);
	const style = fitting(pen, title, width, titleOf(pen.look));
	return [text(pen, title, x, middle + (second.length === 0 ? 5.5 : -4), width, style), ...second];
}

/** The note and the address of a card on one line; nothing when it has neither. */
function secondLine(
	pen: Pen,
	{ note, code, isNoteFirst }: Card,
	x: number,
	y: number,
	width: number,
): readonly Drawn[] {
	const { look } = pen;
	const [plain, mono] = [noteOf(look), codeOf(look)];
	const most = isNoteFirst ? Math.max(0, width - pen.measure(note, fontOf(plain)) - 11) : width;
	const codeWidth = code === "" ? 0 : Math.min(most, pen.measure(code, fontOf(mono)));
	const room = width - (codeWidth === 0 ? 0 : codeWidth + 10);
	// A second line with an address shows the other text only where a useful part of it fits.
	const shown = note === "" || (codeWidth > 0 && room < 44 && !isNoteFirst) ? "" : cut(pen, note, room, plain);
	const start = shown === "" ? x : x + pen.measure(shown, fontOf(plain)) + 10;
	return [
		...(shown === "" ? [] : [text(pen, shown, x, y, room, plain)]),
		...(code === "" ? [] : [text(pen, code, start, y, isNoteFirst ? codeWidth : width, mono)]),
	];
}

/** The chips of a card at its right end, below its two lines. */
function chipsOf(pen: Pen, { chips }: Card, right: number, y: number, width: number): readonly Drawn[] {
	const { look } = pen;
	const style: Style = { size: 11.5, weight: 500, fill: look.ink };
	let end = right;
	// The first one is the most important one: it is there also when a long one follows.
	return chips.flatMap((chip) => {
		const room = width - (right - end);
		if (room < 44) return [];
		const wide = Math.min(pen.measure(chip, fontOf(style)) + 18, room);
		end -= wide + 6;
		return [
			rect({ x: end + 6, y, width: wide, height: 21 }, 10.5, look.chip, { stroke: look.chipEdge }),
			text(pen, chip, end + 15, y + 14.5, wide - 17.5, style),
		];
	});
}

/** A card higher than this has room for facts below its two lines. */
const RICH = 82;

function cardOf(pen: Pen, box: Box, card: Card): Drawn {
	const { x, y, width, height } = box;
	const { look } = pen;
	// In a row of cards with facts, one without them has its name at the same height.
	// With chips in a panel, the two lines of all its cards stand at the same height; else they are in the middle.
	const chipTop = y + height / 2 + 10;
	const middle = pen.isChipped
		? chipTop - 23
		: height > RICH && !pen.hasChips && !card.isLarge
			? y + 31
			: y + height / 2;
	const tile = card.isLarge ? 48 : 38;
	const textX = tile + 23;
	const device = card.logo === undefined ? undefined : DEVICES.get(card.kind);
	const whole = width - textX - 10;
	// Both lines go before the picture of the device.
	const second = [
		{ text: card.note, style: noteOf(look) },
		{ text: card.code, style: codeOf(look) },
	].filter((part) => part.text !== "");
	const needed = Math.max(
		pen.measure(card.title, fontOf(titleOf(look))),
		second.reduce((sum, part) => sum + pen.measure(part.text, fontOf(part.style)) + 10, -10),
	);
	const hasDevice = device !== undefined && needed <= whole - 38;
	const room = whole - (hasDevice ? 38 : 0);
	return node(
		"g",
		{},
		tileOf(pen, card, {
			...{ x: x + 12, y: card.isLarge ? y + (height - tile) / 2 : middle - 19 },
			...{ width: tile, height: tile },
		}),
		...linesOfText(pen, card, x + textX, middle, room),
		...chipsOf(pen, card, x + width - 11, chipTop, width - 11 - (card.isLarge ? textX : 11)),
		...(hasDevice ? [deviceAt(pen.theme, device, x + width - 44, middle - 16, 32)] : []),
		...(card.facts.length > 0
			? [node("path", { d: `M${round(x + 12)} ${round(y + 59.5)}H${round(x + width - 12)}`, stroke: look.cardEdge })]
			: []),
		...card.facts.flatMap(([name, value], at) => {
			const line = y + 79 + at * 20;
			return [
				text(pen, name, x + 12, line, 92, { size: 12, weight: 400, fill: look.quiet }),
				text(pen, value, x + 108, line, width - 120, { size: 12.5, weight: 500, fill: look.ink }),
			];
		}),
	);
}

/** The wide card of a host, with its figures as chips. */
function hostOf(pen: Pen, { x, y, width, height }: Box, card: Card): Drawn {
	const { look } = pen;
	const style: Style = { size: 12.5, weight: 500, fill: look.ink };
	let left = x + 72;
	const end = x + width - 60;
	const chips = card.chips.flatMap((chip) => {
		if (end - left < 50) return [];
		const wide = Math.min(pen.measure(chip, fontOf(style)) + 20, end - left);
		const at = left;
		left += wide + 8;
		return [
			rect({ x: at, y: y + 55, width: wide, height: 24 }, 12, look.chip, { stroke: look.chipEdge }),
			text(pen, chip, at + 10, y + 71.5, wide - 20 + 0.5, style),
		];
	});
	const middle = card.chips.length === 0 ? y + height / 2 : y + 30;
	return node(
		"g",
		{},
		tileOf(pen, card, { x: x + 14, y: middle - (card.chips.length === 0 ? 23 : 16), width: 46, height: 46 }),
		...linesOfText(pen, card, x + 72, middle, width - 72 - 66),
		...chips,
		deviceAt(pen.theme, DEVICES.get(card.kind) ?? DEVICES.get("Server")!, x + width - 56, y + height / 2 - 21, 42),
	);
}

/** The lines with round corners and a ring at each end. All their halos lie below all lines, so a branch stays whole. */
function linesOf({ look }: Pen, lines: readonly Line[]): readonly Drawn[] {
	const paths = lines.map(({ kind, points }) => ({ kind, d: rounded(points), ends: [points[0]!, points.at(-1)!] }));
	const line = (d: string, stroke: string, width: number) =>
		node("path", { d, fill: "none", stroke, "stroke-width": width });
	return [
		...paths.map(({ d }) => line(d, look.ground[0], 7)),
		...paths.map(({ d, kind }) => line(d, look[kind], 2.5)),
		...paths.flatMap(({ ends, kind }) =>
			ends.map(([cx, cy]) =>
				node("circle", {
					...{ cx: round(cx), cy: round(cy), r: 4.5 },
					...{ fill: look.panel, stroke: look[kind], "stroke-width": 2.5 },
				}),
			),
		),
	];
}

/** The path through `points` with a round corner at each turn. */
function rounded(points: Line["points"]): string {
	const parts = points.map(([x, y], at) => {
		const [before, after] = [points[at - 1], points[at + 1]];
		if (before === undefined) return `M${round(x)} ${round(y)}`;
		if (after === undefined) return `L${round(x)} ${round(y)}`;
		const toward = ([px, py]: readonly [number, number]) => {
			const far = Math.hypot(px - x, py - y);
			const by = Math.min(12, far / 2) / (far || 1);
			return `${round(x + (px - x) * by)} ${round(y + (py - y) * by)}`;
		};
		return `L${toward(before)}Q${round(x)} ${round(y)} ${toward(after)}`;
	});
	return parts.join("");
}
