// The small HTTP server under the stand-ins: JSON in and out, on this machine only.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** One request as a stand-in sees it. */
export type Asked = {
	readonly method: string;
	readonly url: URL;
	readonly headers: IncomingMessage["headers"];
	/** Its JSON; the shape is the one that the test expects. */
	// biome-ignore lint/suspicious/noExplicitAny: a stand-in reads what the plugin sent, of any shape.
	readonly body: any;
};

/** What a stand-in answers: a status with JSON, or its own way to end the answer. */
export type Reply =
	| { readonly status: number; readonly json?: unknown; readonly headers?: Record<string, string> }
	| "cut";

/** Serves `reply` at an own port. `"cut"` ends the connection without an answer. */
export async function standInHttp(reply: (asked: Asked) => Reply | Promise<Reply>) {
	const asked: Asked[] = [];
	const server = createServer((request, response) => void answer(request, response));
	const answer = async (request: IncomingMessage, response: ServerResponse) => {
		let text = "";
		for await (const piece of request) text += piece;
		const one: Asked = {
			method: request.method ?? "",
			url: new URL(request.url ?? "/", "http://stand-in"),
			headers: request.headers,
			body: text === "" ? undefined : JSON.parse(text),
		};
		asked.push(one);
		const made = await reply(one);
		if (made === "cut") {
			request.socket.destroy();
			return;
		}
		response.writeHead(made.status, { "Content-Type": "application/json", ...made.headers });
		response.end(made.json === undefined ? "" : JSON.stringify(made.json));
	};
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		/** Every request so far. */
		asked,
		stop: () =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	};
}
