// Where everything stands: rows of panels with cards in equal columns, the hosts as a band between them, and the lines in
// the free space between the panels. It is computed from the number of cards only, so nothing can lie over another thing.
// The templates Network and Compute have a form of their own for the panels above the platform: a path, or tall panels.

/** What a card or a panel leads to: a cluster or a host. */
export type Subject = { readonly kind: "cluster" | "host"; readonly id: string };

/** One card of a panel. */
export type Card = {
	readonly title: string;
	/** The second line; `isCode`: an address, in the typeface for code. */
	readonly note: string;
	readonly code: string;
	readonly logo: string | undefined;
	/** The kind, for the drawn device. */
	readonly kind: string;
	readonly chips: readonly string[];
	readonly facts: readonly (readonly [name: string, value: string])[];
	readonly go: Subject | undefined;
	/** The thing on the card, for the lines that end at a card. */
	readonly id?: string;
	/** Whether its logo is large. */
	readonly isLarge?: true;
	/** Whether a long address is cut, and never the note. */
	readonly isNoteFirst?: true;
};

/** One part of a tall panel: cards with a title above them, and figures by their names. `fills`: few cards become wide. */
export type Layer = {
	readonly title: string;
	readonly cards: readonly Card[];
	readonly specs: readonly (readonly [name: string, value: string])[];
	readonly fills: boolean;
};

/** The content of a cluster in the level Overview. */
export type Sum = { readonly note: string; readonly cards: readonly Card[] };

/** One cluster before it has its place. */
export type Cluster = {
	readonly id: string;
	readonly title: string;
	readonly look: string;
	/** The number of things in it. */
	readonly count: number;
	readonly cards: readonly Card[];
	/** Wide cards above the others: the hosts of the platform. */
	readonly hosts: readonly Card[];
	/** In the level Overview, in place of the cards. */
	readonly sum: Sum | undefined;
	readonly go: Subject | undefined;
	/** Whether only its cards are drawn, without a panel. */
	readonly isBare?: true;
	/** Whether it has a row of its own, from edge to edge. */
	readonly isWhole?: true;
	/** A host as a tall panel: its own card as the head, and its layers. */
	readonly stack?: { readonly head: Card; readonly layers: readonly Layer[] };
};

/** One recorded link between the things of two cards. */
export type Tie = { readonly from: string; readonly to: string };

/** The way from the internet to the panels `above`, from left to right. `singles`: the links that can have a line each. */
export type Path = {
	readonly internet: Cluster | undefined;
	readonly gateways: Cluster | undefined;
	readonly gear: Cluster | undefined;
	readonly singles: readonly Tie[];
};

/** The clusters above the platform, the platform, and those below it. */
export type Plan = {
	readonly above: readonly Cluster[];
	readonly platform: Cluster | undefined;
	readonly below: readonly Cluster[];
	/** The size of a card, and the lines between the clusters by their ids. */
	readonly cardWidth: number;
	readonly cardHeight: number;
	/** How much a card may grow where room is left, as a part of its height. */
	readonly stretch: number;
	readonly links: readonly {
		readonly kind: "network" | "runs";
		readonly from: string;
		readonly to: string;
		/** The side of the panels where the line goes; without it, a network line above and the other one below. */
		readonly side?: "above" | "below";
		/** The single links that this line stands for. */
		readonly ties?: readonly Tie[];
	}[];
	/** The clusters `above` hang on this path. */
	readonly path?: Path;
	/** Whether the clusters `above` are tall panels of the same size. */
	readonly isStacks?: true;
};

/** A place in the drawing. */
export type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** A cluster at its place. */
export type Panel = Box & {
	readonly cluster: Cluster;
	readonly cards: readonly (Box & { readonly card: Card })[];
	readonly hosts: readonly (Box & { readonly card: Card })[];
	/** The layers of a tall panel at their places; `sum`: the place of its number. */
	readonly layers?: readonly LayerPlace[];
	readonly sum?: Box;
};

/** The title of a layer (`y`: its top) and the place of its figures. */
export type LayerPlace = { readonly title: string; readonly y: number; readonly specs: SpecsPlace | undefined };

/** Figures side by side. */
export type SpecsPlace = Box & { readonly values: Layer["specs"] };

/** A line by its corners. */
export type Line = { readonly kind: "network" | "runs"; readonly points: readonly (readonly [number, number])[] };

/** A diagram with a place for everything. */
export type Scene = {
	readonly width: number;
	readonly height: number;
	readonly margin: number;
	/** How large the head is: it grows with the diagram. */
	readonly scale: number;
	readonly panels: readonly Panel[];
	readonly lines: readonly Line[];
};

/** The free space around the diagram: the lines go down in it. */
const MARGIN = 48;
const HEAD = 100;
/** The head of a template: a line can go above the first row. */
const TEMPLATE_HEAD = 124;
/** Between two rows: room for a line of each kind. */
const ROW_GAP = 46;
const PANEL_GAP = 24;
const PAD = 16;
/** The title of a panel. */
const TITLE = 54;
const GAP = 12;
const HOST_HEIGHT = 92;
const HOST_WIDTH = 400;
/** The distance of a line from the row that it leads to. */
const LANE = 15;

type Row = {
	readonly clusters: readonly Cluster[];
	readonly columns: readonly number[];
	readonly rows: number;
	readonly isPlatform: boolean;
};

const cellsOf = (cluster: Cluster) => (cluster.sum === undefined ? cluster.cards.length : 1);

/** The columns of each cluster for the fewest rows of cards that fit into `columns`; `undefined`: they do not fit. */
function fitted(clusters: readonly Cluster[], columns: number): Row | undefined {
	if (clusters.length > columns || (clusters.length > 1 && clusters.some(({ isWhole }) => isWhole))) return undefined;
	if (clusters[0]!.isWhole) return wholeRow(clusters[0]!, columns);
	const counts = clusters.map(cellsOf);
	for (let rows = 1; ; rows++) {
		const each = counts.map((count) => Math.max(1, Math.ceil(count / rows)));
		if (each.reduce((sum, one) => sum + one, 0) <= columns)
			return { clusters, columns: each, rows, isPlatform: false };
	}
}

/** A cluster over the whole width. A single card in it does not become as wide as the diagram. */
function wholeRow(cluster: Cluster, columns: number): Row {
	const cells = cellsOf(cluster);
	const wide = cluster.sum === undefined ? Math.min(columns, Math.max(cells, 2)) : 1;
	return { clusters: [cluster], columns: [wide], rows: Math.ceil(cells / wide), isPlatform: true };
}

/** Breaks `clusters` into rows, in their order, with the least height and the least empty room. */
function broken(clusters: readonly Cluster[], columns: number, cardHeight: number): readonly Row[] {
	const best: { readonly cost: number; readonly rows: readonly Row[] }[] = [{ cost: 0, rows: [] }];
	for (let end = 1; end <= clusters.length; end++) {
		for (let start = end - 1; start >= 0; start--) {
			const row = fitted(clusters.slice(start, end), columns);
			if (row === undefined) break;
			const used = row.columns.reduce((sum, one) => sum + one, 0);
			const filled = row.clusters.reduce((sum, cluster) => sum + cellsOf(cluster), 0);
			const height = TITLE + row.rows * (cardHeight + GAP) + PAD + ROW_GAP;
			const empty = ((used * row.rows - filled + (columns - used) * row.rows) / columns) * (cardHeight + GAP);
			const cost = best[start]!.cost + height + empty * 0.8;
			if (best[end] === undefined || cost < best[end].cost) best[end] = { cost, rows: [...best[start]!.rows, row] };
		}
	}
	return best[clusters.length]!.rows;
}

const hostColumns = (count: number, width: number) =>
	Math.max(1, Math.min(count, Math.floor((width - 2 * PAD + GAP) / (HOST_WIDTH + GAP))));

function heightOf(row: Row, width: number, cardHeight: number): number {
	const hosts = row.clusters[0]!.hosts.length;
	const hostRows = row.isPlatform && hosts > 0 ? Math.ceil(hosts / hostColumns(hosts, width)) : 0;
	return TITLE + hostRows * (HOST_HEIGHT + GAP) + row.rows * (cardHeight + GAP) - GAP + PAD;
}

const mostOf = (plan: Plan) =>
	Math.max(4, ...[...plan.above, ...plan.below].map(cellsOf), plan.platform?.cards.length ?? 0);

function scaleOf(plan: Plan): number {
	const total = [...plan.above, ...plan.below].reduce((sum, cluster) => sum + cellsOf(cluster), 0);
	return Math.min(2, Math.max(1, Math.sqrt(total / 70)));
}

/** The width of the smallest picture in 16:9 around a content of this size. */
const fullWidth = (width: number, height: number, head: number) =>
	Math.max(width + 2 * MARGIN, ((height + head + MARGIN) * 16) / 9);

/**
 * Where the free height goes: into the cards first, then between the rows. `heightWith`: the height of all rows with
 * cards of a height; `cardRows`: the rows of cards that stand above each other in it.
 */
function spread(
	{ cardHeight, stretch }: Plan,
	{
		full,
		head,
		cardRows,
		rows,
	}: { readonly full: number; readonly head: number; readonly cardRows: number; readonly rows: number },
	heightWith: (cardHeight: number) => number,
) {
	const left = (height: number) => full - head - MARGIN - heightWith(height);
	const tall = cardHeight + Math.max(0, Math.min(cardHeight * stretch, left(cardHeight) / Math.max(1, cardRows) - 1));
	const gap = ROW_GAP + Math.max(0, Math.min(40, left(tall) / (rows + 1)));
	const rest = Math.max(0, left(tall) - (gap - ROW_GAP) * (rows - 1));
	return { tall, gap, top: head + rest / 2 };
}

/** The height of rows with the least gap between them. */
const heightOfRows = (rows: readonly Row[], width: number, cardHeight: number) =>
	rows.reduce((sum, row) => sum + heightOf(row, width, cardHeight) + ROW_GAP, 0) - (rows.length === 0 ? 0 : ROW_GAP);

const cardRowsOf = (rows: readonly Row[]) => rows.reduce((sum, row) => sum + row.rows, 0);

/** The panels of `rows` below each other, from the top of `box`. */
function placeRows(rows: readonly Row[], box: Omit<Box, "height">, cardHeight: number, gap: number) {
	let y = box.y;
	return rows.map((row) => {
		const height = heightOf(row, box.width, cardHeight);
		const panels = placeRow(row, { ...box, y, height }, cardHeight);
		y += height + gap;
		return panels;
	});
}

/** The diagram in 16:9. */
export function wideScene(plan: Plan): Scene {
	if (plan.path !== undefined) return pathScene(plan, plan.path);
	if (plan.isStacks) return stackScene(plan);
	const { cardWidth, cardHeight } = plan;
	const most = mostOf(plan);
	const scale = scaleOf(plan);
	const isTemplate = plan.platform?.isWhole || plan.above[0]?.isWhole;
	const head = (isTemplate ? TEMPLATE_HEAD : HEAD) * scale;
	let best: { readonly width: number; readonly height: number; readonly rows: readonly Row[] } | undefined;
	for (let columns = 3; columns <= Math.min(60, Math.max(8, most * 4)); columns++) {
		const width = columns * (cardWidth + GAP) + 2 * PAD + 2 * PANEL_GAP;
		const rows = rowsOf(plan, columns);
		const height = heightOfRows(rows, width, cardHeight) + ROW_GAP;
		const full = fullWidth(width, height, head);
		if (best === undefined || full < best.width - 1) best = { width: full, height, rows };
	}
	const { width, rows } = best!;
	const full = (width * 9) / 16;
	const inner = width - 2 * MARGIN;
	const free = { full, head, cardRows: cardRowsOf(rows), rows: rows.length };
	const { tall, gap, top } = spread(plan, free, (height) => heightOfRows(rows, inner, height));
	const placed = placeRows(rows, { x: MARGIN, y: top, width: inner }, tall, gap);
	return { width, height: full, margin: MARGIN, scale, panels: placed.flat(), lines: linesOf(plan, placed, width) };
}

function rowsOf(plan: Plan, columns: number): readonly Row[] {
	const { platform, cardHeight } = plan;
	const band: Row[] =
		platform === undefined
			? []
			: platform.isWhole
				? [wholeRow(platform, columns)]
				: [
						{
							clusters: [platform],
							columns: [Math.max(1, Math.min(cellsOf(platform), columns))],
							rows: Math.ceil(cellsOf(platform) / columns),
							isPlatform: true,
						},
					];
	return [...broken(plan.above, columns, cardHeight), ...band, ...broken(plan.below, columns, cardHeight)];
}

/** The panels of a row side by side, from edge to edge, each card of the row with the same width. */
function placeRow(row: Row, { x, y, width, height }: Box, cardHeight: number): readonly Panel[] {
	const count = row.clusters.length;
	const columns = row.columns.reduce((sum, one) => sum + one, 0);
	const card = (width - (count - 1) * PANEL_GAP - count * 2 * PAD - (columns - count) * GAP) / columns;
	let left = x;
	return row.clusters.map((cluster, at) => {
		const own = row.columns[at]!;
		const wide = own * card + (own - 1) * GAP + 2 * PAD;
		const box = { x: left, y, width: wide, height };
		left += wide + PANEL_GAP;
		return panelOf(cluster, box, own, cardHeight, hostColumns(cluster.hosts.length, wide));
	});
}

function panelOf(cluster: Cluster, box: Box, columns: number, cardHeight: number, across: number): Panel {
	const [pad, title] = cluster.isBare ? [0, 0] : [PAD, TITLE];
	const grid = (cards: readonly Card[], top: number, wide: number, height: number) => {
		const width = (box.width - 2 * pad - (wide - 1) * GAP) / wide;
		return cards.map((card, at) => ({
			card,
			x: box.x + pad + (at % wide) * (width + GAP),
			y: top + Math.floor(at / wide) * (height + GAP),
			width,
			height,
		}));
	};
	const hosts = grid(cluster.hosts, box.y + title, across, HOST_HEIGHT);
	const below = Math.ceil(hosts.length / across) * (HOST_HEIGHT + GAP);
	return {
		...box,
		cluster,
		hosts,
		cards:
			cluster.sum === undefined
				? grid(cluster.cards, box.y + title + below, columns, cluster.isBare ? HOST_HEIGHT : cardHeight)
				: [],
	};
}

/**
 * The lines. Those from above go down in the left margin and reach a panel from above; those of the platform go in the
 * right margin and reach a panel from below. So the two kinds never cross, and none crosses a panel.
 */
function linesOf(plan: Plan, rows: readonly (readonly Panel[])[], width: number): readonly Line[] {
	const find = (id: string) => {
		for (const [row, panels] of rows.entries()) {
			const at = panels.findIndex(({ cluster }) => cluster.id === id);
			if (at >= 0) return { row, at, panel: panels[at]! };
		}
		return undefined;
	};
	const platform = plan.platform?.id;
	return plan.links.flatMap(({ kind, from, to, side = kind === "network" ? "above" : "below" }): readonly Line[] => {
		const [a, b] = [find(from), find(to)];
		if (a === undefined || b === undefined || a === b) return [];
		const [source, target] = [a.panel, b.panel];
		if (side === "above") {
			// A row over the whole width stands directly above the panel: the shortest line is a straight one.
			if (source.cluster.isWhole && b.row === a.row + 1) {
				const x = target.x + target.width / 2;
				return [
					{
						kind,
						points: [
							[x, source.y + source.height],
							[x, target.y],
						],
					},
				];
			}
			const [trunk, start] = [MARGIN / 2, source.y + source.height / 2];
			// Only the first panel of a row reaches the margin.
			if (a.at !== 0) return [];
			if (to === platform) {
				const end = target.y + target.height / 2;
				return [
					{
						kind,
						points: [
							[source.x, start],
							[trunk, start],
							[trunk, end],
							[target.x, end],
						],
					},
				];
			}
			const [x, lane] = [target.x + target.width - 30, target.y - LANE];
			if (a.row === b.row) {
				const out = source.x + source.width - 30;
				return [
					{
						kind,
						points: [
							[out, source.y],
							[out, lane],
							[x, lane],
							[x, target.y],
						],
					},
				];
			}
			return [
				{
					kind,
					points: [
						[source.x, start],
						[trunk, start],
						[trunk, lane],
						[x, lane],
						[x, target.y],
					],
				},
			];
		}
		const x = target.x + target.width / 2;
		const bottom = target.y + target.height;
		if (b.row === a.row - 1)
			return [
				{
					kind,
					points: [
						[x, source.y],
						[x, bottom],
					],
				},
			];
		const [edge, trunk, start] = [source.x + source.width, width - MARGIN / 2, source.y + source.height / 2];
		return [
			{
				kind,
				points: [
					[edge, start],
					[trunk, start],
					[trunk, bottom + LANE],
					[x, bottom + LANE],
					[x, bottom],
				],
			},
		];
	});
}

/** Between two parts of the path: room for the lines. */
const GUTTER = 64;
const INTERNET_WIDTH = 164;
const GATEWAY_WIDTH = 384;
/** Up to this number of cards, the panels beside the path have one column, and each link can have a line of its own. */
const SINGLES_MAX = 9;
/** The distance of two lines beside each other. */
const LINE_GAP = 11;

type Point = readonly [number, number];
type Start = { readonly from: string; readonly points: readonly Point[] };

/** The parts of a path at a number of columns, before they have their places. */
type Course = {
	readonly strip: readonly { readonly cluster: Cluster; readonly columns: number; readonly width: number }[];
	readonly right: readonly Row[];
	readonly below: readonly Row[];
	/** The width of the picture. */
	readonly full: number;
};

/** The template Network: the path at the left, what hangs on it at its right, and all else below. */
function pathScene(plan: Plan, path: Path): Scene {
	const scale = scaleOf(plan);
	const cells = plan.above.reduce((sum, cluster) => sum + cellsOf(cluster), 0);
	if (path.singles.length > 0 && cells <= SINGLES_MAX) {
		const scene = placePath(plan, path, courseOf(plan, path, scale, 1, 1), scale, true);
		if (scene !== undefined) return scene;
	}
	const gearCells = path.gear === undefined ? 1 : cellsOf(path.gear);
	let best: Course | undefined;
	for (let gear = 1; gear <= Math.min(8, gearCells); gear++)
		for (let columns = 1; columns <= Math.min(60, Math.max(8, mostOf(plan) * 4)); columns++) {
			const course = courseOf(plan, path, scale, columns, gear);
			if (best === undefined || course.full < best.full - 1) best = course;
		}
	return placePath(plan, path, best!, scale, false)!;
}

function courseOf(plan: Plan, path: Path, scale: number, columns: number, gearColumns: number): Course {
	const { cardWidth, cardHeight } = plan;
	const across = (count: number) => count * (cardWidth + GAP) - GAP + 2 * PAD;
	const strip = [
		{ cluster: path.internet, columns: 1, width: INTERNET_WIDTH },
		{ cluster: path.gateways, columns: 1, width: GATEWAY_WIDTH },
		{ cluster: path.gear, columns: gearColumns, width: across(gearColumns) },
	].flatMap(({ cluster, ...more }) => (cluster === undefined ? [] : [{ cluster, ...more }]));
	const right = broken(plan.above, columns, cardHeight);
	const width =
		strip.reduce((sum, part) => sum + part.width + GUTTER, 0) +
		(right.length === 0 ? -GUTTER : across(columns) + PANEL_GAP * 2);
	const stripHeight = Math.max(0, ...strip.map((part) => soloHeight(part.cluster, part.columns, cardHeight)));
	const area = Math.max(stripHeight, heightOfRows(right, across(columns), cardHeight));
	// The rows below have the whole width. A picture that is wider because of its height gives them more columns.
	const fits = (full: number) =>
		Math.max(1, Math.floor((full - 2 * MARGIN - 2 * PAD - 2 * PANEL_GAP) / (cardWidth + GAP)));
	let full = Math.max(width + 2 * MARGIN, cardWidth + 2 * PAD + 2 * PANEL_GAP + GAP + 2 * MARGIN);
	let below: readonly Row[] = [];
	for (let tries = 0; tries < 3; tries++) {
		below = broken(plan.below, Math.max(fits(full), plan.below.length === 0 ? 0 : 1), cardHeight);
		const belowHeight = plan.below.length === 0 ? 0 : heightOfRows(below, full - 2 * MARGIN, cardHeight);
		const height = area + belowHeight + (area > 0 && belowHeight > 0 ? ROW_GAP : 0);
		const next = fullWidth(full - 2 * MARGIN, height, TEMPLATE_HEAD * scale);
		if (next <= full + 1) break;
		full = next;
	}
	return { strip, right, below, full };
}

/** The scene of a course. `isSingle`: with a line for each link; `undefined`: these lines would touch each other. */
function placePath(plan: Plan, path: Path, course: Course, scale: number, isSingle: boolean): Scene | undefined {
	const { strip, right, below, full: width } = course;
	const [full, head, inner] = [(width * 9) / 16, TEMPLATE_HEAD * scale, width - 2 * MARGIN];
	const base = strip.reduce((sum, part) => sum + part.width, 0);
	const gutters = strip.length * GUTTER;
	const rightBase = right.length === 0 ? 0 : inner - base - gutters;
	// The path takes a part of the free width; the panels beside it get the rest.
	const least = right.length === 0 ? 0 : (right[0]?.columns.length ?? 1) * plan.cardWidth;
	const grow = right.length === 0 ? 1 : 1 + Math.max(0, Math.min(0.2, (rightBase - least * 1.6) / Math.max(1, base)));
	const isLast = (at: number) => right.length === 0 && at === strip.length - 1;
	const widths = strip.map((part, at) =>
		isLast(at) && part.cluster.isBare !== true ? inner - (base - part.width) - (gutters - GUTTER) : part.width * grow,
	);
	const stripWidth = widths.reduce((sum, one) => sum + one + GUTTER, 0);
	const rightX = MARGIN + stripWidth;
	const rightWidth = inner - stripWidth;
	// A gear panel that is alone beside the path takes as many columns as it has room for.
	const parts = strip.map((part, at) => {
		const room = Math.floor((widths[at]! - 2 * PAD + GAP) / (plan.cardWidth + GAP));
		const columns = isLast(at) ? Math.max(1, Math.min(cellsOf(part.cluster), room)) : part.columns;
		return { ...part, columns, width: widths[at]! };
	});
	const stripHeight = (height: number) =>
		Math.max(0, ...parts.map((part) => soloHeight(part.cluster, part.columns, height)));
	const areaHeight = (height: number) => Math.max(stripHeight(height), heightOfRows(right, rightWidth, height));
	const gearRows = Math.max(0, ...parts.map((part) => Math.ceil(cellsOf(part.cluster) / part.columns)));
	const hasArea = parts.length > 0 || right.length > 0;
	const joint = hasArea && below.length > 0 ? ROW_GAP : 0;
	const { tall, gap, top } = spread(
		plan,
		{
			...{ full, head, cardRows: Math.max(gearRows, cardRowsOf(right)) + cardRowsOf(below) },
			rows: Math.max(1, right.length) + below.length,
		},
		(height) => areaHeight(height) + joint + heightOfRows(below, inner, height),
	);
	const beside = placeRows(right, { x: rightX, y: top, width: rightWidth }, tall, gap);
	const besideHeight = heightOfRows(right, rightWidth, tall) + Math.max(0, right.length - 1) * (gap - ROW_GAP);
	const area = Math.max(stripHeight(tall), besideHeight);
	const shift = (area - besideHeight) / 2;
	const middle = top + area / 2;
	// A path that nothing hangs on stands in the middle.
	const isLoose = right.length === 0 && parts.at(-1)?.cluster.isBare === true;
	let left = isLoose ? MARGIN + (inner - stripWidth + GUTTER) / 2 : MARGIN;
	const stripPanels = parts.map((part) => {
		const height = soloHeight(part.cluster, part.columns, tall);
		const box = { x: left, y: middle - height / 2, width: part.width, height };
		left += part.width + GUTTER;
		return panelOf(part.cluster, box, part.columns, tall, 1);
	});
	const besidePanels = beside.map((panels) => panels.map((panel) => moved(panel, shift)));
	const belowTop = top + area + (hasArea ? gap : 0);
	const belowPanels = placeRows(below, { x: MARGIN, y: belowTop, width: inner }, tall, gap).flat();
	const lines = isSingle
		? singleLines(path.singles, stripPanels, besidePanels.flat())
		: groupLines(plan, stripPanels, besidePanels);
	if (lines === undefined) return undefined;
	const panels = [...stripPanels, ...besidePanels.flat(), ...belowPanels];
	return { width, height: full, margin: MARGIN, scale, panels, lines };
}

const moved = (panel: Panel, by: number): Panel => ({
	...panel,
	y: panel.y + by,
	cards: panel.cards.map((card) => ({ ...card, y: card.y + by })),
	hosts: panel.hosts.map((card) => ({ ...card, y: card.y + by })),
});

/** The height of a panel in no row. A bare one has only its cards. */
function soloHeight(cluster: Cluster, columns: number, cardHeight: number): number {
	const rows = Math.ceil(cellsOf(cluster) / columns);
	if (cluster.isBare) return (cluster.hosts.length + rows) * (HOST_HEIGHT + GAP) - GAP;
	return TITLE + rows * (cardHeight + GAP) - GAP + PAD;
}

const centerOf = ({ y, height }: Box) => y + height / 2;

/** Where a line leaves the card `box` of `panel` to the right; `around`: below this panel, because it stands between. */
function exitOf(box: Box, panel: Panel, around: Panel | undefined): readonly Point[] {
	const [right, middle] = [box.x + box.width, centerOf(box)];
	if (around === undefined) return [[right, middle]];
	const lane = Math.max(around.y + around.height, panel.y + panel.height) + LANE;
	const isLowest = box.y + box.height > panel.y + panel.height - 1;
	const x = isLowest ? box.x + box.width / 2 : right + LINE_GAP;
	return [
		...(isLowest ? [[x, box.y + box.height] as const] : [[right, middle] as const, [x, middle] as const]),
		[x, lane],
		[around.x + around.width, lane],
	];
}

/** A line for each link, from card to card; `undefined`: two lines of different things would touch each other. */
function singleLines(ties: readonly Tie[], strip: readonly Panel[], beside: readonly Panel[]): Lines | undefined {
	const columns = [...strip.map((panel) => [panel]), beside];
	const places = new Map(
		columns.flatMap((panels, column) =>
			panels.flatMap((panel) =>
				[...panel.hosts, ...panel.cards].map((box) => [box.card.id, { box, panel, column }] as const),
			),
		),
	);
	const lines: { readonly from: string; readonly line: Line }[] = [];
	for (let column = 1; column < columns.length; column++) {
		const targets = new Map<string, Box[]>();
		for (const { from, to } of ties) {
			const target = places.get(to);
			if (target?.column !== column || !places.has(from)) continue;
			targets.set(from, [...(targets.get(from) ?? []), target.box]);
		}
		const starts = [...targets].map(([from, boxes]): Start & { readonly boxes: readonly Box[] } => {
			const source = places.get(from)!;
			const around = source.column < column - 1 ? columns[column - 1]![0] : undefined;
			return { from, points: exitOf(source.box, source.panel, around), boxes };
		});
		const before = columns[column - 1]![0]!;
		const gutter = before.x + before.width;
		if ((starts.length + 1) * LINE_GAP > GUTTER) return undefined;
		for (const [lane, { from, points, boxes }] of inLanes(starts).entries()) {
			const x = gutter + ((lane + 1) * GUTTER) / (starts.length + 1);
			for (const box of boxes)
				lines.push({
					from,
					line: {
						kind: "network",
						points: [...points, [x, points.at(-1)![1]], [x, centerOf(box)], [box.x, centerOf(box)]],
					},
				});
		}
	}
	const isTouching = lines.some(({ from, line }, at) =>
		lines.slice(at + 1).some((other) => other.from !== from && touch(line, other.line)),
	);
	return isTouching ? undefined : lines.map(({ line }) => line);
}

type Lines = readonly Line[];

/** The lanes from left to right in which lines of a tree do not cross: those that go up, those that go down, the others. */
function inLanes<S extends Start & { readonly boxes: readonly Box[] }>(starts: readonly S[]): readonly S[] {
	const yOf = ({ points }: Start) => points.at(-1)![1];
	const isUp = (start: S) => start.boxes.every((box) => centerOf(box) <= yOf(start));
	const isDown = (start: S) => !isUp(start) && start.boxes.every((box) => centerOf(box) >= yOf(start));
	return [
		...starts.filter(isUp).sort((a, b) => yOf(a) - yOf(b)),
		...starts.filter(isDown).sort((a, b) => yOf(b) - yOf(a)),
		...starts.filter((start) => !isUp(start) && !isDown(start)),
	];
}

const pieces = ({ points }: Line) =>
	points.slice(1).map(([x, y], at) => {
		const [px, py] = points[at]!;
		return { left: Math.min(x, px), right: Math.max(x, px), top: Math.min(y, py), bottom: Math.max(y, py) };
	});

const touch = (a: Line, b: Line) =>
	pieces(a).some((one) =>
		pieces(b).some(
			(two) => one.left <= two.right && two.left <= one.right && one.top <= two.bottom && two.top <= one.bottom,
		),
	);

/** One line for each panel beside the path, all on one trunk; between the parts of the path one line for each part. */
function groupLines({ links }: Plan, strip: readonly Panel[], beside: readonly (readonly Panel[])[]): Lines {
	return links.flatMap(({ from, to, ties = [] }): Lines => {
		const start = strip.findIndex(({ cluster }) => cluster.id === from);
		const source = strip[start];
		if (source === undefined) return [];
		const next = strip.findIndex(({ cluster }) => cluster.id === to);
		const row = beside.find((panels) => panels.some(({ cluster }) => cluster.id === to));
		const target = strip[next] ?? row?.find(({ cluster }) => cluster.id === to);
		if (target === undefined) return [];
		const end = next >= 0 ? next : strip.length;
		const last = strip[end - 1]!;
		const trunk = last.x + last.width + GUTTER / 2;
		// Cards without a panel have lines of their own: only those that this link is about.
		const own = (panel: Panel, side: "from" | "to"): readonly Box[] => {
			if (panel.cluster.isBare !== true) return [panel];
			return [...panel.hosts, ...panel.cards].filter(({ card }) => ties.some((tie) => tie[side] === card.id));
		};
		const entries = own(target, "to").map((box): readonly Point[] => {
			if (next >= 0 || row![0] === target)
				return [
					[trunk, centerOf(box)],
					[box.x, centerOf(box)],
				];
			const lane = box.y - LANE;
			return [
				[trunk, lane],
				[box.x + 30, lane],
				[box.x + 30, box.y],
			];
		});
		const exits = own(source, "from").map((box) => exitOf(box, source, start < end - 1 ? last : undefined));
		return exits.flatMap((exit) =>
			entries.map(
				(entry): Line => ({
					kind: "network",
					points: [...exit, [trunk, exit.at(-1)![1]], ...entry],
				}),
			),
		);
	});
}

const STACK_HEAD = 88;
const LAYER_TITLE = 26;
const LAYER_GAP = 14;
const SPECS = 52;
const SUM = 128;
/** The least width of a tall panel: three figures side by side have to be readable. */
const STACK_WIDTH = 380;

type Fit = { readonly cost: number; readonly full: number; readonly rows: readonly (readonly Cluster[])[] };

/** The template Compute: tall panels of one size side by side, the storage beside the hosts as a band below them. */
function stackScene(plan: Plan): Scene {
	const { above, cardWidth, cardHeight, platform } = plan;
	const cells = above.reduce((sum, { cards }) => sum + cards.length, 0) + above.length * 4;
	const scale = Math.min(2, Math.max(1, Math.sqrt(cells / 70)));
	const head = TEMPLATE_HEAD * scale;
	const most = Math.max(1, ...above.map(({ stack }) => Math.max(...stack!.layers.map(({ cards }) => cards.length))));
	const least = Math.max(1, Math.ceil((STACK_WIDTH - 2 * PAD + GAP) / (cardWidth + GAP)));
	const othersAt = (width: number) => {
		const columns = Math.max(1, Math.floor((width - 2 * PAD - 2 * PANEL_GAP) / (cardWidth + GAP)));
		return rowsOf({ ...plan, above: [], platform }, columns);
	};
	const heightWith = (rows: readonly (readonly Cluster[])[], width: number, height: number) => {
		const others = othersAt(width);
		const stacks = rows.map((row) => stackShape(row, width, plan, height).height);
		return (
			stacks.reduce((sum, one) => sum + one + ROW_GAP, 0) +
			heightOfRows(others, width, height) -
			(others.length === 0 ? ROW_GAP : 0)
		);
	};
	let best: Fit | undefined;
	for (let across = 1; across <= Math.max(1, above.length); across++) {
		const rows = evenly(above, across);
		for (let columns = Math.min(least, 2); columns <= Math.max(least, Math.min(most, 8)); columns++) {
			const panel = Math.max(STACK_WIDTH, columns * (cardWidth + GAP) - GAP + 2 * PAD);
			const width = Math.max(across * (panel + PANEL_GAP) - PANEL_GAP, 700);
			const full = fullWidth(width, heightWith(rows, width, cardHeight), head);
			// Rows with different numbers of hosts have panels of different sizes: only where they save much room.
			const cost = full * (above.length % across === 0 ? 1 : 1.3);
			if (best === undefined || cost < best.cost - 1) best = { cost, full, rows };
		}
	}
	const { full: width, rows } = best!;
	const [full, inner] = [(width * 9) / 16, width - 2 * MARGIN];
	const others = othersAt(inner);
	const cardRows = rows.reduce((sum, row) => sum + stackShape(row, inner, plan, cardHeight).cardRows, 0);
	const { tall, gap, top } = spread(
		plan,
		{ full, head, cardRows: cardRows + cardRowsOf(others), rows: rows.length + others.length },
		(height) => heightWith(rows, inner, height),
	);
	let y = top;
	const placed = rows.map((row) => {
		const shape = stackShape(row, inner, plan, tall);
		const panels = row.map((cluster, at) =>
			stackOf(
				cluster,
				{ x: MARGIN + at * (shape.width + PANEL_GAP), y, width: shape.width, height: shape.height },
				shape,
				tall,
			),
		);
		y += shape.height + gap;
		return panels;
	});
	const all = [...placed, ...placeRows(others, { x: MARGIN, y, width: inner }, tall, gap)];
	return { width, height: full, margin: MARGIN, scale, panels: all.flat(), lines: linesOf(plan, all, width) };
}

/** `clusters` in rows of up to `across`, as equal as they can be. */
function evenly(clusters: readonly Cluster[], across: number): readonly (readonly Cluster[])[] {
	const rows = Math.ceil(clusters.length / across);
	return Array.from({ length: rows }, (_, at) =>
		clusters.slice(Math.ceil((at * clusters.length) / rows), Math.ceil(((at + 1) * clusters.length) / rows)),
	);
}

/** The size that all tall panels of a row have, and the height of each layer: the same layer stands at the same height. */
type StackShape = {
	readonly width: number;
	readonly height: number;
	readonly columns: number;
	/** The rows of cards of each layer, and whether it has figures. A layer that no panel has takes no room. */
	readonly layers: readonly { readonly rows: number; readonly hasSpecs: boolean }[];
	readonly cardRows: number;
};

const layerColumns = ({ fills, cards }: Layer, columns: number) =>
	fills ? Math.max(1, Math.min(columns, cards.length)) : columns;

const layerHeight = ({ rows, hasSpecs }: StackShape["layers"][number], cardHeight: number) =>
	rows === 0 && !hasSpecs ? 0 : LAYER_TITLE + rows * (cardHeight + GAP) + (hasSpecs ? SPECS : -GAP) + LAYER_GAP;

function stackShape(row: readonly Cluster[], width: number, { cardWidth }: Plan, cardHeight: number): StackShape {
	const panel = (width - (row.length - 1) * PANEL_GAP) / row.length;
	const columns = Math.max(1, Math.floor((panel - 2 * PAD + GAP) / (cardWidth + GAP)));
	const layers = row[0]!.stack!.layers.map((_, at) => {
		const same = row.map(({ stack }) => stack!.layers[at]!);
		return {
			rows: Math.max(...same.map((layer) => Math.ceil(layer.cards.length / layerColumns(layer, columns)))),
			hasSpecs: same.some(({ specs }) => specs.length > 0),
		};
	});
	const sum = row.some((cluster) => cluster.sum !== undefined) ? SUM : 0;
	const content = layers.reduce((all, layer) => all + layerHeight(layer, cardHeight), 0);
	return {
		...{ width: panel, columns, layers },
		height: STACK_HEAD + sum + content - (content === 0 ? 0 : LAYER_GAP) + PAD,
		cardRows: layers.reduce((all, { rows }) => all + rows, 0),
	};
}

function stackOf(cluster: Cluster, box: Box, { columns, layers }: StackShape, cardHeight: number): Panel {
	let y = box.y + STACK_HEAD;
	const sum = cluster.sum === undefined ? undefined : { ...box, y: y - TITLE + 8, height: SUM + TITLE - 8 };
	if (sum !== undefined) y += SUM;
	const cards: (Box & { readonly card: Card })[] = [];
	const places: LayerPlace[] = [];
	for (const [at, layer] of cluster.stack!.layers.entries()) {
		const shape = layers[at]!;
		const own = layerColumns(layer, columns);
		const width = (box.width - 2 * PAD - (own - 1) * GAP) / own;
		const top = y + LAYER_TITLE;
		for (const [n, card] of layer.cards.entries())
			cards.push({
				card,
				x: box.x + PAD + (n % own) * (width + GAP),
				y: top + Math.floor(n / own) * (cardHeight + GAP),
				...{ width, height: cardHeight },
			});
		const specs =
			layer.specs.length === 0
				? undefined
				: {
						...{ x: box.x + PAD, y: top + shape.rows * (cardHeight + GAP), width: box.width - 2 * PAD },
						...{ height: SPECS, values: layer.specs },
					};
		if (layer.cards.length > 0 || specs !== undefined) places.push({ title: layer.title, y, specs });
		y += layerHeight(shape, cardHeight);
	}
	return { ...box, cluster, cards, hosts: [], layers: places, ...(sum === undefined ? {} : { sum }) };
}

/** The width of the diagram for a narrow screen. */
const TALL_WIDTH = 390;

/** The diagram for a narrow screen: one column, without lines. */
export function tallScene(plan: Plan): Scene {
	const margin = 12;
	const inner = TALL_WIDTH - 2 * margin;
	const { path, platform, cardHeight } = plan;
	let y = 84;
	const clusters = [path?.internet, path?.gateways, path?.gear, ...plan.above, platform, ...plan.below];
	const panels = clusters.flatMap((cluster) => {
		if (cluster === undefined) return [];
		const box = (height: number) => {
			const place = { x: margin, y, width: inner, height };
			y += height + 16;
			return place;
		};
		if (cluster.stack !== undefined) {
			const shape = stackShape([cluster], inner, plan, cardHeight);
			return [stackOf(cluster, box(shape.height), shape, cardHeight)];
		}
		const row: Row = { clusters: [cluster], columns: [1], rows: cellsOf(cluster), isPlatform: true };
		const height = cluster.isBare ? soloHeight(cluster, 1, cardHeight) : heightOf(row, inner, cardHeight);
		return [panelOf(cluster, box(height), 1, cardHeight, 1)];
	});
	return { width: TALL_WIDTH, height: y, margin, scale: 1, panels, lines: [] };
}
