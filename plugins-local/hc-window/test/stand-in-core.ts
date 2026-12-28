// A stand-in for hc's core on a Unix socket of its own: `hello`, then the framed form, with the terminals, machines
// and layout documents that the test sets. As the real one it takes a document only over the version that it has, and
// tells every connection of the new one.

import { once } from "node:events";
import { createServer, type Socket } from "node:net";

const HEAD = 9;
const EVENTS = 7;

/** A stand-in core at `path`. */
export async function standInCore(path: string) {
	const sockets = new Set<Socket>();
	const core = {
		terminals: [] as object[],
		machines: [] as object[],
		/** The method of each call that it got. */
		called: new Set<string>(),
		/** The machine of each program that it was asked to run; `""` is the local one. Each one runs out of time but that on `quick`. */
		ran: [] as string[],
		/** The document `herdr-app` by machine; `""` is the local one. */
		documents: {} as Record<string, unknown>,
		versions: {} as Record<string, number>,
		/** Another writer: runs once, just before the next write of the plugin is looked at. */
		rival: undefined as (() => void) | undefined,
		/**
		 * Holds back the answer to a `doc.get` or `doc.set` for this machine (`""`: the local one), made when the call came,
		 * until it resolves.
		 */
		docGate: undefined as ((machine: string, method: string) => Promise<void> | undefined) | undefined,
		/** The word with which a `doc.get` for this machine is refused, if it is. */
		docRefusal: undefined as ((machine: string) => string | undefined) | undefined,
		/** The machine of each `doc.get`. */
		docCalls: [] as string[],
		/** Sends an event on the event stream to every connected socket. */
		emit(params: object) {
			for (const socket of sockets) send(socket, EVENTS, { method: "event", params });
		},
		/** Writes a document, as a Herdr window does. */
		write(machine: string, value: unknown) {
			core.documents[machine] = value;
			core.versions[machine] = versionOf(machine) + 1;
			core.emit({ type: "doc" });
		},
		/** Ends every connection; a new one is taken. */
		drop() {
			for (const socket of sockets) socket.destroy();
		},
		/** Ends every connection and listens no more. */
		async stop() {
			server.close();
			for (const socket of sockets) socket.destroy();
			await once(server, "close");
		},
	};
	const versionOf = (machine: string) => core.versions[machine] ?? (core.documents[machine] === undefined ? 0 : 1);
	const answerOf = (method: string, params: Params = {}) => {
		core.called.add(method);
		switch (method) {
			case "hello":
				return { generation: 1, framed: true, core: { name: "here" } };
			case "events.subscribe":
				return { channel: EVENTS, seq: 1, terminals: core.terminals };
			case "doc.get": {
				core.docCalls.push(params.on ?? "");
				const refusal = core.docRefusal?.(params.on ?? "");
				if (refusal !== undefined) throw new Refusal(refusal);
				return { value: core.documents[params.on ?? ""] ?? null, version: versionOf(params.on ?? "") };
			}
			case "doc.set": {
				const machine = params.on ?? "";
				const { rival } = core;
				core.rival = undefined;
				rival?.();
				if (params.version !== versionOf(machine)) throw new Refusal("conflict");
				core.write(machine, params.value);
				return { version: versionOf(machine) };
			}
			case "terminal.get": {
				const record = core.terminals.find((one) => "address" in one && one.address === params.terminal);
				if (record === undefined) throw new Refusal("not_found");
				return record;
			}
			case "machine.exec":
				core.ran.push(params.on ?? "");
				return { code: null, stdout: "", stderr: "", timed_out: params.on !== "quick" };
			case "terminal.keep":
				return {};
			default:
				return { machines: core.machines };
		}
	};
	const server = createServer((socket) => {
		sockets.add(socket);
		socket.on("close", () => sockets.delete(socket));
		socket.on("error", () => {});
		let unread = Buffer.alloc(0);
		let framed = false;
		socket.on("data", (bytes) => {
			unread = Buffer.concat([unread, bytes]);
			if (!framed) {
				const { id, method } = JSON.parse(unread.toString());
				socket.write(`${JSON.stringify({ id, result: answerOf(method) })}\n`);
				unread = Buffer.alloc(0);
				framed = true;
				return;
			}
			while (unread.length >= HEAD && unread.length >= HEAD + unread.readUInt32LE(5)) {
				const end = HEAD + unread.readUInt32LE(5);
				if (unread.readUInt32LE(0) === 0) {
					const { id, method, params } = JSON.parse(unread.subarray(HEAD, end).toString());
					const gate = method.startsWith("doc.") ? core.docGate?.(params?.on ?? "", method) : undefined;
					const outcome = outcomeOf(() => answerOf(method, params));
					const reply = () => {
						if (!socket.destroyed) send(socket, 0, { id, ...outcome });
					};
					if (gate === undefined) reply();
					else void gate.then(reply);
				}
				unread = unread.subarray(end);
			}
		});
	});
	server.listen(path);
	await once(server, "listening");
	return core;
}

type Params = { readonly on?: string; readonly version?: number; readonly value?: unknown; readonly terminal?: string };

/** The core's word for a call that it does not do. */
class Refusal extends Error {}

function outcomeOf(answer: () => object): object {
	try {
		return { result: answer() };
	} catch (error) {
		if (!(error instanceof Refusal)) throw error;
		return { error: { message: error.message, data: { kind: error.message } } };
	}
}

/** One message as a data frame. As the real core does it: a line on the event stream, no line end on an answer. */
function send(socket: Socket, channel: number, message: object) {
	const body = Buffer.from(JSON.stringify(message) + (channel === 0 ? "" : "\n"));
	const head = Buffer.alloc(HEAD);
	head.writeUInt32LE(channel, 0);
	head.writeUInt32LE(body.length, 5);
	socket.write(Buffer.concat([head, body]));
}
