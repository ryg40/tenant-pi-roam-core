// A core of hc for the tests: it knows some machines, keeps each call, and reaches no other computer.

import { createServer, type Server, type Socket } from "node:net";

type Json = Record<string, unknown>;

/** What a stand-in core was asked, and the machines it has. */
export class StandInCore {
	readonly calls: { readonly method: string; readonly params: Json }[] = [];
	machines: Json[] = [];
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
				for (const line of lines) {
					const { id, method, params } = JSON.parse(line);
					this.calls.push({ method, params });
					socket.write(`${JSON.stringify({ jsonrpc: "2.0", id, result: this.#resultOf(method, params) })}\n`);
				}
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

	/** The parameters of each call that changes the machines. */
	writes(): { readonly method: string; readonly params: Json }[] {
		return this.calls.filter(({ method }) => /^machine\.(?!list$)/.test(method));
	}

	#resultOf(method: string, params: Json): Json {
		switch (method) {
			case "hello":
				return { core: { name: "here" }, version: "1.0.0" };
			case "terminal.list":
				return { terminals: [], machines: this.machines };
			case "machine.list":
				return { machines: this.machines };
			case "machine.add":
				return { name: params.target };
			default:
				return {};
		}
	}
}
