// A stand-in for the owner-task producer of tenant-pi: a WebSocket on a free port of loopback that draws the surfaces
// which the test sets, in the producer's shape, and keeps the clicks that it gets.

import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

/** One open task of a surface. */
export type Drawn = { readonly label: string; readonly text: string; readonly choices: readonly string[] };

/** A click as the producer gets it. */
export type Click = { readonly name: string; readonly context: Readonly<Record<string, string>> };

/** Starts a producer without surfaces. */
export async function standInProducer() {
	const surfaces = new Map<string, readonly object[]>();
	const sockets = new Set<Duplex>();
	const clicks: Click[] = [];
	const server = createServer();
	server.on("upgrade", (request, socket) => {
		const key = `${request.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`;
		socket.write(
			"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
				`Sec-WebSocket-Accept: ${createHash("sha1").update(key).digest("base64")}\r\n\r\n`,
		);
		sockets.add(socket);
		socket.on("close", () => sockets.delete(socket));
		socket.on("error", () => {});
		for (const [address, components] of surfaces) socket.write(frame([created(address, components)]));
		// A click comes in one chunk here: it is short, and it comes over loopback.
		socket.on("data", (chunk) => {
			const text = unmasked(chunk);
			if (text !== undefined) clicks.push((JSON.parse(text) as { readonly action: Click }).action);
		});
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const send = (message: object) => {
		for (const socket of sockets) socket.write(frame([message]));
	};
	return {
		url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/a2ui`,
		clicks,
		/** Draws the tasks of a coordinator. */
		draw: (address: string, space: string, revision: string, tasks: readonly Drawn[]) => {
			const components = componentsOf(address, space, revision, tasks);
			surfaces.set(address, components);
			send(created(address, components));
		},
		/** Takes the surface of a coordinator away. */
		drop: (address: string) => {
			surfaces.delete(address);
			send({ version: "1.0", deleteSurface: { surfaceId: `owner-tasks:${address}` } });
		},
		/** Ends every link; the producer goes on. */
		cut: () => {
			for (const socket of sockets) socket.destroy();
		},
		stop: () => {
			for (const socket of sockets) socket.destroy();
			server.close();
		},
	};
}

const created = (address: string, components: readonly object[]) => ({
	version: "1.0",
	createSurface: { surfaceId: `owner-tasks:${address}`, components },
});

function componentsOf(address: string, space: string, revision: string, tasks: readonly Drawn[]): object[] {
	const target = { targetCoordinator: address, targetRevision: revision };
	const text = (id: string, words: string) => ({ id, component: "Text", text: words });
	const button = (id: string, words: string, name: string, context: object) => [
		{ id, component: "Button", child: `${id}_text`, action: { event: { name, context } } },
		text(`${id}_text`, words),
	];
	const rows = tasks.map(({ label, text: words, choices }) => {
		const on = { ...target, targetLabel: label };
		return [
			text(`open_text_${label}`, `[${label}] ${words}\n    - https://example.com/${label}`),
			...choices.flatMap((choice, at) =>
				button(`choice_${label}_${at}`, choice, "choose", { ...on, optionId: `${label}${at}` }),
			),
			{
				id: `other_${label}`,
				component: "TextField",
				"@metadata": { extensions: { walkr_draftKey: `question ${words}`, walkr_maxLength: 1000 } },
			},
			...button(`use_text_${label}`, "Use text", "other", {
				...on,
				[`other_${label}`]: { path: `/other_${label}` },
			}),
		];
	});
	const parts = [
		text("hdr_title", space),
		text("hdr_coord", `coordinator · ${address}`),
		...rows.flat(),
		...button("close", "Close", "close", target),
	];
	return [{ id: "root", component: "Column", children: parts.map(({ id }) => id) }, ...parts];
}

/** A text frame of a server. */
function frame(messages: readonly object[]): Buffer {
	const body = Buffer.from(JSON.stringify(messages));
	const head = Buffer.from([0x81, 126, 0, 0]);
	head.writeUInt16BE(body.length, 2);
	return body.length < 126 ? Buffer.concat([Buffer.from([0x81, body.length]), body]) : Buffer.concat([head, body]);
}

/** The text of a client's frame, if it is one. */
function unmasked(chunk: Buffer): string | undefined {
	if (chunk[0] !== 0x81) return undefined;
	const start = chunk[1] === 0xfe ? 4 : 2;
	const mask = chunk.subarray(start, start + 4);
	return Buffer.from(chunk.subarray(start + 4).map((byte, at) => byte ^ (mask[at % 4] ?? 0))).toString();
}
