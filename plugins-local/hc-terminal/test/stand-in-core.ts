// A stand-in for hc's core on a Unix socket of its own: `hello`, then the framed form with one live terminal `t1` that
// the test prints into. Output keeps to the credit of its observer as the real core does: what does not fit is dropped.
// The terminal has the size of the viewer that resized or typed last; one that attaches takes it only before that.

import { once } from "node:events";
import { createServer, type Socket } from "node:net";

const HEAD = 9;

/** The calls that hc answers only after its list of terminals is on the disk (`flush_observed` in its `api.rs`). */
const NEEDS_DISK = new Set(["terminal.get", "terminal.list", "terminal.read", "terminal.wait"]);

/** The credit of a new stream, as the real core gives it. */
export const FIRST_CREDIT = 256 * 1024;

type Observer = { readonly socket: Socket; readonly channel: number; credit: number };
type Size = { readonly cols: number; readonly rows: number };

/** A stand-in core at `path`. */
export async function standInCore(path: string) {
	const sockets = new Set<Socket>();
	const observers = new Set<Observer>();
	const viewers = new Set<{ readonly socket: Socket; readonly channel: number }>();
	/** Whether a viewer took the size: then none gets it by attaching. */
	let taken = false;
	const core = {
		/** When the current terminal at `t1` started (`created_ms`). */
		created: 1,
		/** When `true`, `terminal.attach` omits `created_ms` while `terminal.get` still returns `created`. */
		omitAttachCreated: false,
		/** Optional hook called right before `terminal.attach` answers (`observe`: observer attachment). */
		onAttach: undefined as ((observe: boolean) => void) | undefined,
		/** Optional hook intercepting `terminal.attach` replies so tests can reorder or refuse either attachment. */
		attachHandler: undefined as
			| ((observe: boolean, reply: (error?: { readonly kind: string; readonly message: string }) => void) => void)
			| undefined,
		/** Optional hook called right after an observer attachment sends its initial resize frame. */
		onObserved: undefined as (() => void) | undefined,
		/** Closes the stream of each viewer or observer: with the `facts` of the end, or for another reason. */
		endStream(of: "viewer" | "observer", facts?: object) {
			const body = Buffer.from(facts === undefined ? "" : JSON.stringify(facts));
			for (const { socket, channel } of of === "observer" ? observers : viewers) send(socket, channel, 2, body);
		},
		/** Optional hook that gets the answer to each `hello`, so a test can hold it back. */
		onHello: undefined as ((answer: () => void) => void) | undefined,
		/** Optional hook that sends the first frame of an observer, its size, later. */
		onFirstSize: undefined as ((send: () => void) => void) | undefined,
		/** Optional hook that gets the answer to each question, so a test can hold it back or print before it. */
		onQuestion: undefined as ((answer: () => void, needsDisk: boolean) => void) | undefined,
		/** How many bytes were sent on the open connections. */
		get sent() {
			let bytes = 0;
			for (const socket of sockets) bytes += socket.bytesWritten;
			return bytes;
		},
		/** How many connections are open. */
		get connections() {
			return sockets.size;
		},
		/** The size of the terminal, and each change of it. */
		size: { cols: 80, rows: 24 } as Size,
		sizes: [] as string[],
		/** A viewer gives the terminal `size`, as a Herdr window does when the person there uses it. */
		resize(size: Size) {
			taken = true;
			if (size.cols === core.size.cols && size.rows === core.size.rows) return;
			core.size = size;
			core.sizes.push(`${size.cols}x${size.rows}`);
			for (const { socket, channel } of observers) send(socket, channel, 3, bytesOf(size));
		},
		/** The size of a character that each viewer told as it attached or later, in order. */
		cells: [] as unknown[],
		/** The text of each input frame, in order. */
		typed: [] as string[],
		/** The size reports of the viewers' own terminals (`AUTOMATIC_INPUT`), in order. */
		reports: [] as string[],
		attached: 0,
		/** The files that `terminal.put` got, by name, and the folder it says they are in. */
		put: [] as { readonly terminal: unknown; readonly name: string; readonly text: string }[],
		beside: "/tmp/it's here",
		/** The folder of the terminal. */
		cwd: "/",
		/** Optional hc status object (`app`, `state`, `kind`) returned by `terminal.attach` and `terminal.get`. */
		status: undefined as { readonly app?: string; readonly state?: string; readonly kind?: string } | undefined,
		/** The credit that was given beyond the first. */
		granted: 0,
		/** The program prints `bytes`. */
		print(bytes: Buffer) {
			for (const observer of observers) {
				const fits = bytes.subarray(0, observer.credit);
				observer.credit -= fits.length;
				if (fits.length > 0) send(observer.socket, observer.channel, 0, fits);
			}
		},
		/** Reads nothing more of what comes, as when only the way up stands still. */
		pause() {
			for (const socket of sockets) socket.pause();
		},
		/** Ends every connection and listens no more. */
		async stop() {
			server.close();
			for (const socket of sockets) socket.destroy();
			await once(server, "close");
		},
	};
	const server = createServer((socket) => {
		sockets.add(socket);
		let observer: Observer | undefined;
		let channels = 0;
		/** The size of this connection's viewer. */
		let viewer: Size = { cols: 80, rows: 24 };
		socket.on("error", () => {});
		socket.on("close", () => {
			sockets.delete(socket);
			if (observer !== undefined) observers.delete(observer);
			for (const each of viewers) if (each.socket === socket) viewers.delete(each);
		});
		const call = (method: string, params: Record<string, unknown>): object => {
			if (method === "terminal.put") {
				const name = String(params.name);
				core.put.push({
					terminal: params.terminal,
					name,
					text: Buffer.from(String(params.data), "base64").toString(),
				});
				return { path: `${core.beside}/${name}` };
			}
			if (method !== "terminal.attach")
				return {
					state: "live",
					title: "sh",
					cwd: core.cwd,
					created_ms: core.created,
					...(core.status === undefined ? {} : { status: core.status }),
					...core.size,
					terminals: [],
				};
			core.attached += 1;
			channels += 1;
			if (params.observe === true) {
				core.onAttach?.(true);
				observer = { socket, channel: channels, credit: FIRST_CREDIT };
				observers.add(observer);
			} else {
				core.onAttach?.(false);
				viewers.add({ socket, channel: channels });
				core.cells.push((params.display as { readonly cell: unknown }).cell);
				viewer = { cols: Number(params.cols), rows: Number(params.rows) };
				if (!taken) {
					core.resize(viewer);
					taken = false;
				}
			}
			return {
				channel: channels,
				terminal: {
					address: params.terminal,
					...(core.omitAttachCreated ? {} : { created_ms: core.created }),
					...(core.status === undefined ? {} : { status: core.status }),
				},
				resize_notifications: params.observe === true,
				automatic_input: params.observe !== true,
			};
		};
		const frame = (channel: number, kind: number, body: Buffer) => {
			if (channel === 0) {
				const { id, method, params } = JSON.parse(body.toString());
				const answer = (error?: { readonly kind: string; readonly message: string }) => {
					if (socket.destroyed) return;
					if (error !== undefined) {
						send(
							socket,
							0,
							0,
							Buffer.from(JSON.stringify({ id, error: { message: error.message, data: { kind: error.kind } } })),
						);
						return;
					}
					const result = call(method, params);
					send(socket, 0, 0, Buffer.from(JSON.stringify({ id, result })));
					if (params.observe === true) {
						const first = () => {
							send(socket, (result as { readonly channel: number }).channel, 3, bytesOf(core.size));
							core.onObserved?.();
						};
						if (core.onFirstSize === undefined) first();
						else core.onFirstSize(first);
					}
				};
				if (method === "terminal.attach") {
					if (core.attachHandler === undefined) answer();
					else core.attachHandler(params.observe === true, answer);
				} else if (method === "terminal.put" || core.onQuestion === undefined) answer();
				else core.onQuestion(answer, NEEDS_DISK.has(method));
			} else if (kind === 0) {
				core.typed.push(body.toString());
				core.resize(viewer);
			} else if (kind === 3) {
				viewer = { cols: body.readUInt16LE(0), rows: body.readUInt16LE(2) };
				core.resize(viewer);
			} else if (kind === 5) core.cells.push(JSON.parse(body.toString()).cell);
			else if (kind === 6) core.reports.push(body.toString());
			else if (kind === 1 && observer?.channel === channel) {
				core.granted += body.readUInt32LE();
				observer.credit += body.readUInt32LE();
			}
		};
		let unread = Buffer.alloc(0);
		let framed = false;
		socket.on("data", (bytes) => {
			unread = Buffer.concat([unread, bytes]);
			if (!framed) {
				const { id } = JSON.parse(unread.toString());
				unread = Buffer.alloc(0);
				framed = true;
				const answer = () => {
					if (!socket.destroyed) socket.write(`${JSON.stringify({ id, result: { generation: 1 } })}\n`);
				};
				if (core.onHello === undefined) answer();
				else core.onHello(answer);
				return;
			}
			while (unread.length >= HEAD && unread.length >= HEAD + unread.readUInt32LE(5)) {
				const end = HEAD + unread.readUInt32LE(5);
				frame(unread.readUInt32LE(0), unread.readUInt8(4), unread.subarray(HEAD, end));
				unread = unread.subarray(end);
			}
		});
	});
	server.listen(path);
	await once(server, "listening");
	return core;
}

function bytesOf({ cols, rows }: Size): Buffer {
	const body = Buffer.alloc(4);
	body.writeUInt16LE(cols, 0);
	body.writeUInt16LE(rows, 2);
	return body;
}

function send(socket: Socket, channel: number, kind: number, body: Buffer) {
	const head = Buffer.alloc(HEAD);
	head.writeUInt32LE(channel, 0);
	head.writeUInt8(kind, 4);
	head.writeUInt32LE(body.length, 5);
	socket.write(Buffer.concat([head, body]));
}
