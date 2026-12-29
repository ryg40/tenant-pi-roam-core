// Local projects of open hc spaces, read directly over hc's local Unix socket (as `plugins-local/worktrees/core.ts`).
// Never starts a core; without a running core, the list is empty and `hcAvailable` is false.

import { existsSync, readFileSync } from "node:fs";
import { readlink } from "node:fs/promises";
import { createConnection } from "node:net";
import { homedir } from "node:os";
import { basename } from "node:path";
import type { SpacesResult } from "./own.ts";
import { resolveProject } from "./project.ts";

type Json = { readonly [member: string]: unknown };
const json = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): readonly unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

function corePath(): string {
	const { HC_SOCKET, HC_SESSION, XDG_RUNTIME_DIR, XDG_STATE_HOME } = process.env;
	if (HC_SOCKET) return HC_SOCKET;
	const session = HC_SESSION || "default";
	if (XDG_RUNTIME_DIR) return `${XDG_RUNTIME_DIR}/herdr-core/${session}.sock`;
	// Without a runtime folder, as on macOS, hc listens in its state folder. It stays there when the runtime folder comes
	// later, and core.lock says so. Any other place in that file can belong to another hc by now.
	const state = `${XDG_STATE_HOME || `${homedir()}/.local/state`}/herdr-core/${session}`;
	const own = `${state}/${session}.sock`;
	const stayed = existsSync(`${state}/core.lock`) && readFileSync(`${state}/core.lock`, "utf8") === own;
	const runtime = `/run/user/${process.getuid?.() ?? 0}`;
	return stayed || !existsSync(runtime) ? own : `${runtime}/herdr-core/${session}.sock`;
}

/** Lists the local projects of open hc spaces, deduplicated by canonical main checkout. */
export async function openHcSpaces(): Promise<SpacesResult> {
	const core = await queryCore();
	if (core === undefined) return { projects: [], hcAvailable: false };

	const byAddr = new Map<string, { spaceId: string; label: string; folder: string; created: number }>();
	await Promise.all(
		list(core.terminals.terminals)
			.map(json)
			.filter(({ state, address }) => state === "live" && text(address) !== "" && !text(address).includes("/"))
			.map(async (r) => {
				const labels = json(r.labels);
				const where = text(labels.where);
				let folder = text(json(r.foreground).cwd) || text(r.cwd);
				if (!folder.startsWith("/") && typeof r.pid === "number")
					folder = await readlink(`/proc/${r.pid}/cwd`).catch(() => "");
				byAddr.set(text(r.address), {
					spaceId: text(labels["herdr.space"]),
					label: where.includes(" / ") ? where.slice(0, where.lastIndexOf(" / ")) : "",
					folder: folder.startsWith("/") ? folder : "",
					created: typeof r.created_ms === "number" ? r.created_ms : 0,
				});
			}),
	);

	const entries: { name: string; folder: string }[] = [];
	const seen = new Set<string>();
	for (const space of list(json(core.layout?.value).spaces).map(json)) {
		const id = text(space.id);
		if (id === "") continue;
		const inside = spaceAddresses(space).flatMap((a) => (byAddr.has(a) ? [byAddr.get(a)!] : []));
		if (inside.length === 0) continue;
		seen.add(id);
		const folder = inside.find((t) => t.folder !== "")?.folder || text(space.folder);
		if (folder.startsWith("/"))
			entries.push({ name: text(space.name) || inside[0]?.label || basename(folder) || id, folder });
	}
	for (const t of [...byAddr.values()].sort((a, b) => a.created - b.created)) {
		if (t.spaceId === "" || seen.has(t.spaceId) || t.folder === "") continue;
		seen.add(t.spaceId);
		entries.push({ name: t.label || basename(t.folder) || t.spaceId, folder: t.folder });
	}

	const byProject = new Map<string, Set<string>>();
	await Promise.all(
		entries.map(async ({ name, folder }) => {
			const resolved = await resolveProject(folder);
			if (resolved.kind !== "project") return;
			(byProject.get(resolved.project) ?? byProject.set(resolved.project, new Set()).get(resolved.project)!).add(
				name,
			);
		}),
	);
	const projects = [...byProject.entries()]
		.map(([project, names]) => ({
			project,
			name: project === "/" ? "/" : basename(project),
			spaces: [...names].sort((a, b) => a.localeCompare(b)),
		}))
		.sort((a, b) => a.name.localeCompare(b.name) || a.project.localeCompare(b.project));
	return { projects, hcAvailable: true };
}

function spaceAddresses(space: Json): string[] {
	const out: string[] = [];
	const walk = (node: unknown, depth: number) => {
		if (depth > 32) return;
		const item = json(node);
		if (item.type === "block") {
			const terminal = text(json(item.content).terminal);
			if (terminal !== "") out.push(terminal);
		} else for (const child of list(item.children)) walk(child, depth + 1);
	};
	for (const tab of list(space.tabs)) walk(json(tab).root, 0);
	return out;
}

function queryCore(): Promise<{ readonly terminals: Json; readonly layout: Json | undefined } | undefined> {
	const { promise, resolve } = Promise.withResolvers<
		{ readonly terminals: Json; readonly layout: Json | undefined } | undefined
	>();
	const socket = createConnection(corePath());
	const empty = { terminals: {}, layout: undefined };
	const late = setTimeout(() => resolve(empty), 5_000);
	let terminals: Json | undefined;
	let layout: Json | undefined;
	let layoutDone = false;
	const chunks: Buffer[] = [];
	let size = 0;

	socket.on("connect", () => {
		socket.write('{"jsonrpc":"2.0","id":1,"method":"terminal.list","params":{}}\n');
		socket.write('{"jsonrpc":"2.0","id":2,"method":"doc.get","params":{"name":"herdr-app","on":null}}\n');
	});
	socket.on("data", (chunk) => {
		chunks.push(chunk);
		size += chunk.length;
		if (size > 64 * 1024 * 1024) return resolve(empty);
		if (!chunk.includes(10)) return;
		const lines = Buffer.concat(chunks).toString("utf8").split("\n");
		chunks.splice(0, chunks.length, Buffer.from(lines.pop() ?? ""));
		try {
			for (const line of lines) {
				if (line === "") continue;
				const p = json(JSON.parse(line));
				if (p.id === 1) terminals = p.error === undefined ? json(p.result) : {};
				else if (p.id === 2) {
					layout = p.error === undefined ? json(p.result) : undefined;
					layoutDone = true;
				}
			}
			if (terminals !== undefined && layoutDone) resolve({ terminals, layout });
		} catch {
			resolve(empty);
		}
	});
	socket.on("error", (e: NodeJS.ErrnoException) =>
		resolve(e.code === "ENOENT" || e.code === "ECONNREFUSED" ? undefined : empty),
	);
	socket.on("close", () => resolve({ terminals: terminals ?? {}, layout }));
	return promise.finally(() => {
		clearTimeout(late);
		socket.destroy();
	});
}
