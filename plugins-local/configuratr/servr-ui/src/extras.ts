// Appends the plugin's extra matrix groups (Hooks, Accounts, Last saves) after servr's Modules section, keeping every
// servr section above unchanged in order and appearance.

import type { ExtraData } from "./types.ts";

type ExtraCell = {
	id: string;
	who: string;
	name: string;
	where: string;
	value: unknown;
	text: string;
	unit: string;
	look: "on" | "off" | "value" | "none";
	access: { kind: "lock"; reason: string };
};

type ExtraRow = {
	id: string;
	label: string;
	section: "hooks" | "accounts" | "saves";
	path: string;
	description: string;
	cells: Record<string, ExtraCell | null>;
	shared: ExtraCell | null;
	differs: boolean;
	facts: readonly (readonly [string, string])[];
	explain: readonly string[];
	raw: unknown;
};

type ExtraGroup = { id: string; title: string; note: string; sub: boolean; rows: ExtraRow[] };

const LOGIN_WORDS: Readonly<Record<string, string>> = {
	valid: "Login valid",
	expired: "Login expired",
	none: "No login",
	unknown: "Login not reported",
};

const lock = (reason: string) => ({ kind: "lock" as const, reason });
const emptyCells = (extra: ExtraData) => Object.fromEntries(extra.hookHarnesses.map((id) => [id, null]));

function hookGroup(extra: ExtraData): ExtraGroup | null {
	if (extra.hookHarnesses.length === 0) return null;
	const broken = extra.unread.filter((entry) => entry.part === "hooks");
	const rows: ExtraRow[] = [
		...broken.map(
			(entry, index): ExtraRow => ({
				id: `hook:broken:${entry.harness}:${index}`,
				label: `${entry.harness} hooks`,
				section: "hooks",
				path: entry.path,
				description: `Not known: ${entry.path} cannot be read.`,
				cells: emptyCells(extra),
				shared: {
					id: `hook:broken:${entry.harness}:${index}`,
					who: entry.harness,
					name: `${entry.harness} hooks`,
					where: entry.path,
					value: null,
					text: "?",
					unit: "",
					look: "none",
					access: lock(`The file ${entry.path} cannot be read.`),
				},
				differs: false,
				facts: [["Path", entry.path]],
				explain: [],
				raw: entry,
			}),
		),
		...extra.hooks.map((hook, index): ExtraRow => {
			const matcher = hook.matcher ?? "Every time";
			const program = hook.program ?? "A command";
			const facts: [string, string][] = [
				["Harness", hook.harness],
				["Program", program],
				["Matcher", matcher],
				["State", hook.on ? "on" : "off"],
			];
			if (hook.group !== "") facts.push(["Group", hook.group]);
			return {
				id: `hook:${index}`,
				label: hook.event,
				section: "hooks",
				path: program,
				description:
					"The program of this hook, without its command line. Hooks that a plugin brings are not listed.",
				cells: emptyCells(extra),
				shared: {
					id: `hook:${index}`,
					who: hook.harness,
					name: `${hook.event} (${hook.harness})`,
					where: [hook.group, matcher].filter(Boolean).join(" · "),
					value: hook.on,
					text: hook.on ? "ON" : "OFF",
					unit: program,
					look: hook.on ? "on" : "off",
					access: lock("Read-only: hooks cannot be changed on this page."),
				},
				differs: false,
				facts,
				explain: [],
				raw: {
					harness: hook.harness,
					group: hook.group,
					event: hook.event,
					matcher: hook.matcher,
					program: hook.program,
					on: hook.on,
				},
			};
		}),
	];
	if (rows.length === 0) {
		rows.push({
			id: "hook:none",
			label: "No hooks configured",
			section: "hooks",
			path: "",
			description: "The program of each hook, without its command line. Hooks that a plugin brings are not listed.",
			cells: {},
			shared: {
				id: "hook:none",
				who: "This host",
				name: "Hooks",
				where: "",
				value: null,
				text: "none",
				unit: "",
				look: "none",
				access: lock("No hooks found in the hook files."),
			},
			differs: false,
			facts: [],
			explain: [],
			raw: [],
		});
	}
	return {
		id: "hooks",
		title: "Hooks",
		note: `${extra.hooks.length} rows, read-only`,
		sub: false,
		rows,
	};
}

function accountGroup(extra: ExtraData): ExtraGroup | null {
	if (extra.accounts.length === 0) {
		if (!extra.accountsReading) return null;
		return { id: "accounts", title: "Accounts", note: "reading accounts...", sub: false, rows: [] };
	}
	const rows: ExtraRow[] = [];
	const notes: string[] = [];
	for (const group of extra.accounts) {
		const serviceLabel = extra.serviceNames[group.service] ?? group.service;
		if (group.accounts.length > 0 && !group.accounts.some((account) => account.active)) {
			notes.push(`${serviceLabel}: active account is not known`);
		}
		for (const account of group.accounts) {
			const loginText = LOGIN_WORDS[account.login] ?? account.login;
			const facts: [string, string][] = [
				["Service", serviceLabel],
				["Active", account.active ? "yes" : "no"],
				["Login", loginText],
			];
			if (account.plan !== null) facts.push(["Plan", account.plan]);
			rows.push({
				id: `account:${group.service}:${account.label}`,
				label: account.label,
				section: "accounts",
				path: serviceLabel,
				description: "Active is the account that a new session takes.",
				cells: {},
				shared: {
					id: `account:${group.service}:${account.label}`,
					who: serviceLabel,
					name: account.label,
					where: account.plan === null ? loginText : `${loginText}, plan ${account.plan}`,
					value: account.active ? "active" : account.login,
					text: account.active ? "ACTIVE" : account.login,
					unit: account.plan ?? "",
					look: account.active ? "on" : account.login === "expired" || account.login === "none" ? "off" : "value",
					access: lock("Read-only: accounts cannot be changed on this page."),
				},
				differs: false,
				facts,
				explain: [],
				raw: { service: group.service, ...account },
			});
		}
		if (group.failure !== null) {
			const detail = group.failure;
			rows.push({
				id: `account:failed:${group.service}`,
				label: serviceLabel,
				section: "accounts",
				path: "",
				description: detail,
				cells: {},
				shared: {
					id: `account:failed:${group.service}`,
					who: serviceLabel,
					name: `${serviceLabel} accounts`,
					where: detail,
					value: null,
					text: "!",
					unit: "",
					look: "none",
					access: lock(detail),
				},
				differs: false,
				facts: [["Error", detail]],
				explain: [],
				raw: { service: group.service, failure: group.failure },
			});
		}
	}
	return {
		id: "accounts",
		title: "Accounts",
		note: notes.length > 0 ? `${notes.join(" · ")} · read-only` : "read-only",
		sub: false,
		rows,
	};
}

function savesGroup(extra: ExtraData): ExtraGroup | null {
	if (extra.files.length === 0) return null;
	const rows: ExtraRow[] = extra.files.map((entry) => {
		const ok = entry.state === "ok";
		const note = ok
			? "servr copies the file before each save. Choose a copy to preview taking it back."
			: `The file is ${entry.state}.`;
		return {
			id: `saves:${entry.file}`,
			label: entry.label,
			section: "saves",
			path: entry.path,
			description: note,
			cells: {},
			shared: {
				id: `saves:${entry.file}`,
				who: entry.label,
				name: `Last saves of ${entry.label}`,
				where: entry.path,
				value: entry.state,
				text: ok ? "Copies" : entry.state,
				unit: "",
				look: ok ? "value" : "none",
				access: lock(ok ? "Open to view backup copies." : note),
			},
			differs: false,
			facts: [
				["File", entry.path],
				["State", entry.state],
			],
			explain: [],
			raw: entry,
		};
	});
	return {
		id: "saves",
		title: "Last saves",
		note: "take a save back after preview",
		sub: false,
		rows,
	};
}

/** Appends plugin extras after servr's own groups (and updates the Modules note while inventory is reading). */
export function withExtras<G extends { id: string; note: string }>(groups: readonly G[], extra: ExtraData | null): G[] {
	if (extra === null) return [...groups];
	const base = extra.modulesReading
		? groups.map((group) => (group.id === "modules" ? { ...group, note: "reading inventory..." } : group))
		: [...groups];
	const added = [hookGroup(extra), accountGroup(extra), savesGroup(extra)].filter(
		(group): group is ExtraGroup => group !== null,
	);
	return [...base, ...(added as unknown as G[])];
}

/** Returns the writable files associated with a matrix row so the Sheet can open Last saves for them. */
export function writableFilesOf(
	row: { id: string; section: string; cells: Readonly<Record<string, unknown>> },
	harnesses: readonly { readonly id: string }[],
	extra: ExtraData | null,
): ExtraData["files"] {
	if (extra === null) return [];
	if (row.section === "saves") {
		const id = row.id.slice("saves:".length);
		return extra.files.filter((entry) => entry.file === id);
	}
	if (row.section === "models") return extra.files.filter((entry) => entry.file === "herdr" && entry.state === "ok");
	if (row.section === "settings") {
		const ids = new Set(harnesses.filter(({ id }) => row.cells[id] != null).map(({ id }) => id));
		return extra.files.filter((entry) => ids.has(entry.file) && entry.state === "ok");
	}
	return [];
}
