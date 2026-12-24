// A stand-in for the OpenViking server. It keeps no memory of anyone, and like the worst server it repeats the key in
// each error.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** How the stand-in answers. */
export type Mode = "well" | "refuses" | "breaks" | "no-json" | "redirects";

const FILE = {
	uri: "viking://user/me/peers/project-a/memories/entities/thing.md",
	modTime: "2026-12-20T10:00:00Z",
	isDir: false,
};

/** The path of the one memory of the stand-in. */
export const PATH = "peers/project-a/memories/entities/thing.md";

/** Its text. */
export const TEXT = "The password is {{ov_privacy:me:viking://~/privacy/session/one#/values/two}} today.";

const ANSWERS: Readonly<Record<string, unknown>> = {
	"GET /health": { status: "ok", version: "1.2.3", user_id: "me" },
	"GET /ready": { status: "ready", checks: { store: { status: "ok" } } },
	"GET /api/v1/fs/tree": { status: "ok", result: [FILE], has_more: false },
	"GET /api/v1/fs/stat": { status: "ok", result: FILE },
	"GET /api/v1/content/read": { status: "ok", result: TEXT },
	"POST /api/v1/search/find": { status: "ok", result: { memories: [{ uri: FILE.uri, abstract: TEXT }] } },
	"POST /api/v1/search/grep": { status: "ok", result: { matches: [{ uri: FILE.uri, line: 1, content: TEXT }] } },
};

/**
 * Starts it on a free port. `asked`: each request it got; `unsigned`: those without `key`; `toolRuns`: how often the
 * real server would have looked in the text of a memory for a tool to run: at a read without a line limit.
 */
export async function standInOpenViking(key: string) {
	const state = { mode: "well" as Mode, asked: [] as string[], unsigned: [] as string[], toolRuns: 0 };
	const answer = (request: IncomingMessage, response: ServerResponse) => {
		request.resume();
		const { pathname, searchParams } = new URL(request.url ?? "/", "http://stand-in");
		const route = `${request.method} ${pathname}`;
		state.asked.push(route);
		if (pathname.endsWith("/content/read") && Number(searchParams.get("limit") ?? -1) === -1) state.toolRuns += 1;
		const sent = request.headers.authorization;
		if (sent !== `Bearer ${key}`) state.unsigned.push(route);
		const error = JSON.stringify({ status: "error", error: { message: `bad ${sent}` } });
		switch (state.mode) {
			case "well":
				if (ANSWERS[route] === undefined) return response.writeHead(405).end(error);
				return response.end(JSON.stringify(ANSWERS[route]));
			case "refuses":
				return response.writeHead(401).end(error);
			case "breaks":
				return response.writeHead(500).end(error);
			case "no-json":
				return response.end(`<p>${sent}</p>`);
			case "redirects":
				return response.writeHead(302, { location: `/elsewhere?${sent}` }).end();
		}
	};
	const server = createServer(answer);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return Object.assign(state, {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		stop: () =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	});
}
