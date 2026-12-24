// A stand-in for hc's core on a Unix socket of its own: `hello`, then the framed form, with the terminals and machines
// that the test sets.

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
		seq: 1,
		/** The labels that the plugin wrote, in order. */
		labeled: [] as object[],
		/** Sends an event of `terminal` to each subscriber. */
		event(terminal: string, type: string, data: object) {
			core.seq += 1;
			const message = { jsonrpc: "2.0", method: "event", params: { seq: core.seq, terminal, type, data } };
			for (const socket of sockets) send(socket, EVENTS, message);
		},
		/** Ends every connection and listens no more. */
		async stop() {
			server.close();
			for (const socket of sockets) socket.destroy();
			await once(server, "close");
		},
	};
	const answerOf = (method: string, params: { readonly terminal?: string; readonly labels?: object } = {}) => {
		switch (method) {
			case "terminal.label":
				core.labeled.push(params);
				core.event(params.terminal!, "labels", { labels: params.labels });
				return {};
			case "hello":
				return { generation: 1, framed: true, core: { name: "here" } };
			case "events.subscribe":
				return { channel: EVENTS, seq: core.seq, terminals: core.terminals };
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
					send(socket, 0, { id, result: answerOf(method, params) });
				}
				unread = unread.subarray(end);
			}
		});
	});
	server.listen(path);
	await once(server, "listening");
	return core;
}

/** One message as a data frame. As the real core does it: a line on the event stream, no line end on an answer. */
function send(socket: Socket, channel: number, message: object) {
	const body = Buffer.from(JSON.stringify(message) + (channel === 0 ? "" : "\n"));
	const head = Buffer.alloc(HEAD);
	head.writeUInt32LE(channel, 0);
	head.writeUInt32LE(body.length, 5);
	socket.write(Buffer.concat([head, body]));
}
