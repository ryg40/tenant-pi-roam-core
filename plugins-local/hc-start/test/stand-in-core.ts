// A core of hc for the tests: it answers the calls that the plugin makes, keeps each one, and starts nothing.

import { createServer, type Server, type Socket } from "node:net";

type Json = Record<string, unknown>;

/** What a stand-in core was asked, and how it behaves. */
export class StandInCore {
	readonly calls: { readonly method: string; readonly params: Json }[] = [];
	readonly terminals: Json[] = [];
	machines: Json[] = [];
	/** How many client socket connections were accepted. */
	connections = 0;
	/** Makes the terminal and ends the link without an answer, as when the core is lost in the middle. */
	loseRuns = false;
	/** Ends the link at `terminal.list` with labels, so that nobody can look a start up. */
	loseLookups = false;
	/** Remote folders for which `machine.exec ["test", "-d", folder]` answers code 1. */
	readonly missingFolders = new Set<string>();
	/** Leaves HOME out where `machine.exec` runs. */
	noHome = false;
	/** The programs that the check of the programs does not find; it finds each other one. */
	readonly missingPrograms = new Set<string>();
	/** Herdr's shared layout on the local machine. */
	layout: { version: number; value: Json } = {
		version: 1,
		value: { spaces: [{ id: "sp1", name: "One", folder: "/", tabs: [] }] },
	};
	/** Herdr's shared layout on remote machines, by machine name. */
	readonly remoteLayouts = new Map<string, { version: number; value: Json }>();
	/** Runs after each answer: what changes here changes between two calls of the plugin. */
	answered: ((method: string) => void) | undefined;
	/** Runs when a terminal was ended. */
	killed: ((address: unknown) => void) | undefined;
	/** Another writer of the layout: runs one time, just before the next write is looked at. */
	rival: (() => void) | undefined;
	readonly #server: Server;
	readonly #sockets = new Set<Socket>();

	constructor() {
		this.#server = createServer((socket) => {
			this.connections += 1;
			this.#sockets.add(socket);
			socket.on("close", () => this.#sockets.delete(socket));
			socket.on("error", () => {});
			let unread = "";
			socket.on("data", (bytes) => {
				const lines = (unread + bytes).split("\n");
				unread = lines.pop() ?? "";
				for (const line of lines) this.#answer(socket, JSON.parse(line));
			});
		});
	}

	/** Listens at `path`. */
	async listen(path: string): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#server.listen(path, resolve);
		await promise;
	}

	/** Ends it and its links. */
	async close(): Promise<void> {
		const { promise, resolve } = Promise.withResolvers<void>();
		this.#server.close(() => resolve());
		for (const socket of this.#sockets) socket.destroy();
		await promise;
	}

	/** The parameters of each call of `method`. */
	of(method: string): Json[] {
		return this.calls.filter((call) => call.method === method).map(({ params }) => params);
	}

	#layoutFor(on: unknown): { version: number; value: Json } {
		return typeof on === "string" ? (this.remoteLayouts.get(on) ?? { version: 0, value: {} }) : this.layout;
	}

	#setLayoutFor(on: unknown, next: { version: number; value: Json }): void {
		if (typeof on === "string") this.remoteLayouts.set(on, next);
		else this.layout = next;
	}

	#answer(socket: Socket, { id, method, params }: { id: number; method: string; params: Json }): void {
		this.calls.push({ method, params });
		if (method === "terminal.run") {
			const { argv, cwd, labels, on } = params;
			const local = `t${this.terminals.length + 1}`;
			const address = typeof on === "string" ? `${on}/${local}` : local;
			const foreground = { name: "bash" };
			this.terminals.push({ address, argv, cwd, labels, foreground, state: "live", created_ms: 1, turn: 0 });
			if (this.loseRuns) socket.destroy();
			else this.#send(socket, { id, result: { address } });
			this.answered?.(method);
			return;
		}
		if (method === "terminal.label") {
			const terminal = this.terminals.find(({ address }) => address === params.terminal);
			const labels = { ...(terminal?.labels as Json | undefined), ...(params.labels as Json) };
			// As hc: an empty value takes the label off.
			if (terminal !== undefined)
				terminal.labels = Object.fromEntries(Object.entries(labels).filter(([, value]) => value !== ""));
		}
		if (method === "terminal.kill") this.killed?.(params.terminal);
		if (method === "doc.set") {
			this.rival?.();
			this.rival = undefined;
			const current = this.#layoutFor(params.on);
			const stale = params.version !== current.version;
			if (!stale) this.#setLayoutFor(params.on, { version: current.version + 1, value: params.value as Json });
			const error = { code: -32000, message: "another version", data: { kind: "conflict" } };
			this.#send(socket, stale ? { id, error } : { id, result: {} });
			return;
		}
		if (method === "terminal.list" && params.labels !== undefined && this.loseLookups) socket.destroy();
		else this.#send(socket, { id, result: this.#resultOf(method, params) });
		this.answered?.(method);
	}

	#resultOf(method: string, params: Json): Json {
		switch (method) {
			case "hello":
				return { core: { name: "here" } };
			case "machine.list":
				return { machines: this.machines };
			case "doc.get":
				return this.#layoutFor(params.on);
			case "terminal.list": {
				const labels = Object.entries((params.labels ?? {}) as Json);
				// As hc: the ended ones only with `all`.
				const terminals = this.terminals.filter(
					(one) =>
						(params.all === true || one.state !== "finished") &&
						labels.every(([name, value]) => (one.labels as Json)[name] === value),
				);
				return { terminals };
			}
			case "terminal.get":
				return this.terminals.find(({ address }) => address === params.terminal) ?? {};
			case "machine.exec": {
				const argv = params.argv as string[];
				if (argv[0] === "test") {
					const code = argv[1] === "-d" && this.missingFolders.has(argv[2] ?? "") ? 1 : 0;
					return { code, stdout: "", stderr: "" };
				}
				if (argv[2]?.includes("$HOME")) {
					const stdout = Buffer.from(this.noHome ? "" : `/srv/${params.on ?? "here"}`).toString("base64");
					return { code: 0, stdout, stderr: "" };
				}
				// The check of the programs names them after its script and the shell.
				const names = argv.slice(4).filter((name) => !this.missingPrograms.has(name));
				const found = names.map((name) => `hc-start-found:${name}\t/bin/${name}\n`);
				const stdout = `${found.join("")}hc-start-checked\n`;
				return { code: 0, stdout: Buffer.from(stdout).toString("base64"), stderr: "" };
			}
			default:
				return {};
		}
	}

	#send(socket: Socket, answer: Json): void {
		socket.write(`${JSON.stringify({ jsonrpc: "2.0", ...answer })}\n`);
	}
}
