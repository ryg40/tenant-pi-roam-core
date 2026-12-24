// A core of hc for the tests: it answers the calls that the plugin makes, keeps each one, and starts nothing.

import { createServer, type Server, type Socket } from "node:net";

type Json = Record<string, unknown>;

/** What a stand-in core was asked, and how it behaves. */
export class StandInCore {
	readonly calls: { readonly method: string; readonly params: Json }[] = [];
	readonly terminals: Json[] = [];
	/** Makes the terminal and ends the link without an answer, as when the core is lost in the middle. */
	loseRuns = false;
	/** Ends the link at `terminal.list` with labels, so that nobody can look a start up. */
	loseLookups = false;
	/** Herdr's shared layout. */
	layout: { version: number; value: Json } = {
		version: 1,
		value: { spaces: [{ id: "sp1", name: "One", folder: "/", tabs: [] }] },
	};
	/** Runs when a terminal was ended. */
	killed: ((address: unknown) => void) | undefined;
	/** Another writer of the layout: runs one time, just before the next write is looked at. */
	rival: (() => void) | undefined;
	readonly #server: Server;
	readonly #sockets = new Set<Socket>();

	constructor() {
		this.#server = createServer((socket) => {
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

	#answer(socket: Socket, { id, method, params }: { id: number; method: string; params: Json }): void {
		this.calls.push({ method, params });
		if (method === "terminal.run") {
			const { argv, cwd, labels } = params;
			const address = `t${this.terminals.length + 1}`;
			const foreground = { name: "bash" };
			this.terminals.push({ address, argv, cwd, labels, foreground, state: "live", created_ms: 1, turn: 0 });
			if (this.loseRuns) socket.destroy();
			else this.#send(socket, { id, result: { address } });
			return;
		}
		if (method === "terminal.kill") this.killed?.(params.terminal);
		if (method === "doc.set") {
			this.rival?.();
			this.rival = undefined;
			const stale = params.version !== this.layout.version;
			if (!stale) this.layout = { version: this.layout.version + 1, value: params.value as Json };
			const error = { code: -32000, message: "another version", data: { kind: "conflict" } };
			this.#send(socket, stale ? { id, error } : { id, result: {} });
			return;
		}
		if (method === "terminal.list" && params.labels !== undefined && this.loseLookups) socket.destroy();
		else this.#send(socket, { id, result: this.#resultOf(method, params) });
	}

	#resultOf(method: string, params: Json): Json {
		switch (method) {
			case "hello":
				return { core: { name: "here" } };
			case "machine.list":
				return { machines: [] };
			case "doc.get":
				return this.layout;
			case "terminal.list": {
				const labels = Object.entries((params.labels ?? {}) as Json);
				const terminals = this.terminals.filter((one) =>
					labels.every(([name, value]) => (one.labels as Json)[name] === value),
				);
				return { terminals };
			}
			case "terminal.get":
				return this.terminals.find(({ address }) => address === params.terminal) ?? {};
			case "machine.exec": {
				const argv = params.argv as string[];
				// The check of the programs names them after its script and the shell; each is there.
				const found =
					argv[0] === "test" ? "" : argv.slice(4).map((name) => `hc-start-found:${name}\t/bin/${name}\n`);
				const stdout = `${[...found].join("")}hc-start-checked\n`;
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
