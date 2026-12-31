// The colours of the light and the dark look, and the colour and the icon of each cluster.

/** The theme of a drawing. */
export type Theme = "light" | "dark";

/** The colours of a theme. */
export type Look = {
	readonly ground: readonly [string, string];
	readonly panel: string;
	readonly edge: string;
	readonly card: string;
	readonly cardEdge: string;
	readonly tile: string;
	readonly tileEdge: string;
	readonly chip: string;
	readonly chipEdge: string;
	readonly ink: string;
	readonly quiet: string;
	readonly network: string;
	readonly runs: string;
};

/** The two themes. */
export const LOOKS: Readonly<Record<Theme, Look>> = {
	light: {
		ground: ["#f7f9fc", "#eaf0f9"],
		panel: "#ffffff",
		edge: "#d5dce8",
		card: "#ffffff",
		cardEdge: "#e3e8f1",
		tile: "#ffffff",
		tileEdge: "#e3e8f1",
		chip: "#eef2f8",
		chipEdge: "#dde4ef",
		ink: "#14203a",
		quiet: "#56657f",
		network: "#2563eb",
		runs: "#5b6577",
	},
	dark: {
		ground: ["#0d1422", "#111b2e"],
		panel: "#16213a",
		edge: "#263452",
		card: "#1e2b47",
		cardEdge: "#2f3f63",
		tile: "#f3f6fb",
		tileEdge: "#f3f6fb",
		chip: "#22304f",
		chipEdge: "#3a4b72",
		ink: "#f4f7fd",
		quiet: "#9fb0cf",
		network: "#5b9bff",
		runs: "#9aa9c4",
	},
};

/** The colour of a cluster in each theme, and its icon: strokes on 24 units. */
export type Accent = { readonly light: string; readonly dark: string; readonly icon: string };

const GLOBE = "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18";
const NODES = "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4";
const DEVICES = "M3 5h14v10H3zM2 19h11M16 11h5v9h-5z";
const CHIP = "M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4";
const DOTS = "M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z";
const SERVER = "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4";
const BOX = "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5l8-4.5M12 12v9";
const STACKED = "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0";
const APP = "M4 5h16v14H4zM4 9h16M7 7h.01M10 7h.01";

const accent = (light: string, dark: string, icon: string): Accent => ({ light, dark, icon });

const ACCENTS: ReadonlyMap<string, Accent> = new Map([
	["Network Infrastructure", accent("#2563eb", "#5b9bff", NODES)],
	["Security Cameras", accent("#d61f4a", "#fb7185", "M3 7l12-3l2 7l-12 3zM9 13v6M5 19h8M17 8l4-1")],
	["Access and Secrets", accent("#a21caf", "#e879f9", "M8 11a4 4 0 1 0 0 8a4 4 0 0 0 0-8M11 12l8-8M16 7l3 3")],
	["Web Sites", accent("#0369a1", "#38bdf8", GLOBE)],
	["AI and LLM", accent("#7c3aed", "#a78bfa", CHIP)],
	["Agentic Development", accent("#4338ca", "#818cf8", "M8 7l-5 5l5 5M16 7l5 5l-5 5M14 4l-4 16")],
	["Media and Personal Storage", accent("#047857", "#34d399", "M3 5h18v14H3zM10 9l5 3l-5 3z")],
	["Backup", accent("#0f766e", "#2dd4bf", "M3 4h18v5H3zM5 9v11h14V9M10 13h4")],
	["Compute Platform", accent("#3b3f46", "#f58a2c", SERVER)],
	["Smart Home", accent("#b45309", "#fbbf24", "M3 11l9-8l9 8M6 9v11h12V9M10 20v-6h4v6")],
	["Consumer Devices", accent("#0e7490", "#22d3ee", DEVICES)],
	["Other", accent("#475569", "#94a3b8", DOTS)],
	["Server", accent("#3b3f46", "#f58a2c", SERVER)],
	["Virtual machine", accent("#2563eb", "#5b9bff", APP)],
	["Container", accent("#4338ca", "#818cf8", BOX)],
	["App", accent("#047857", "#34d399", DOTS)],
	["Host", accent("#c2570c", "#f58a2c", SERVER)],
	["Named network", accent("#0e7490", "#22d3ee", GLOBE)],
	["Way in", accent("#2563eb", "#5b9bff", "M14 4h6v16h-6M3 12h11M10 8l4 4l-4 4")],
	["Shared parts", accent("#475569", "#818cf8", STACKED)],
	["Part", accent("#7c3aed", "#a78bfa", CHIP)],
]);

/** The colours for groups that the owner added. */
const MORE = [
	accent("#be4b0a", "#fb923c", DOTS),
	accent("#4d7c0f", "#a3e635", DOTS),
	accent("#9f1239", "#fda4af", DOTS),
	accent("#1d4ed8", "#93c5fd", DOTS),
];

/** The colour and the icon of a cluster. The same name always has the same. */
export function accentOf(name: string): Accent {
	const known = ACCENTS.get(name);
	if (known !== undefined) return known;
	const sum = [...name].reduce((all, letter) => all + letter.codePointAt(0)!, 0);
	return MORE[sum % MORE.length]!;
}
