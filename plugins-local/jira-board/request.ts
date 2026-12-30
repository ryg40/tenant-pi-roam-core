// One request with a JSON answer. It follows no redirect, so a key never goes to another host than the one of the
// configuration, and its errors say the code only: an error's own words can hold the address.

import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { Failure } from "./failure.ts";
import { parsed } from "./json.ts";

export { at, listAt, parsed, textAt } from "./json.ts";

/** One request. */
export type Ask = {
	readonly method?: "GET" | "POST" | "PUT";
	readonly headers: Readonly<Record<string, string>>;
	readonly body?: unknown;
	readonly signal?: AbortSignal | undefined;
};

/** The answer: its status, and its JSON (`undefined`: it is none). */
export type Answer = {
	readonly status: number;
	readonly value: unknown;
	readonly header: (name: string) => string;
	/** The bytes of the body that was sent, and of the one that came. */
	readonly sent: number;
	readonly received: number;
};

/** How long an answer may take, whole. */
const WAIT_MS = 30_000;

/** The most bytes of an answer. */
const BYTES_MAX = 32 * 1024 * 1024;

/** Sends one request. Throws `not-sent` when it never went out, and `lost` when nobody knows what became of it. */
export async function ask(url: URL, { method = "GET", headers, body, signal }: Ask): Promise<Answer> {
	const { promise, resolve, reject } = Promise.withResolvers<Answer>();
	const bytes = body === undefined ? undefined : Buffer.from(JSON.stringify(body));
	const request = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
		method,
		// A connection of its own: one that was kept can be closed under a request, and nobody knows if it arrived.
		agent: false,
		headers: {
			Accept: "application/json",
			"User-Agent": "jira-board",
			...headers,
			...(bytes === undefined ? {} : { "Content-Type": "application/json", "Content-Length": String(bytes.length) }),
		},
		...(signal === undefined ? {} : { signal }),
	});
	// Before the connection stands (with https: before its certificate is checked), no byte of the request goes out.
	let isConnected = false;
	request.on("socket", (socket) => {
		socket.once(url.protocol === "https:" ? "secureConnect" : "connect", () => {
			isConnected = true;
		});
	});
	const fail = (said: string) => reject(new Failure(isConnected ? "lost" : "not-sent", said));
	const failed = (error: NodeJS.ErrnoException) => fail(error.code ?? "");
	const timer = setTimeout(() => {
		fail("no answer in time");
		request.destroy();
	}, WAIT_MS);
	request.on("error", failed);
	request.on("response", (answer) => {
		wholeOf(answer).then(
			(body) =>
				resolve({
					status: answer.statusCode ?? 0,
					value: parsed(body.toString("utf8")),
					header: headerOf(answer),
					sent: bytes?.length ?? 0,
					received: body.length,
				}),
			failed,
		);
	});
	request.end(bytes);
	try {
		return await promise;
	} finally {
		clearTimeout(timer);
	}
}

/** The value of a good answer; every other one is a refusal by `who`, with the words that `saidBy` finds in it. */
export function good(
	{ status, value, header }: Answer,
	who: string,
	saidBy: (value: unknown) => string = () => "",
): unknown {
	if (status >= 200 && status < 300) return value;
	const said = `${who} ${status}${saidBy(value)}`;
	if (status >= 300 && status < 400) throw new Failure("redirect", said);
	const wait = header("retry-after").trim();
	const waitMs = waitOf(wait) ?? 0;
	// Jira Data Center includes `retry-after: 0` on responses while rate-limit tokens remain.
	if (status === 429 || (status === 403 && ((wait !== "" && wait !== "0") || header("x-ratelimit-remaining") === "0")))
		throw new Failure("busy", /^\d+$/.test(wait) && wait !== "0" ? `${said}; again in ${wait} s` : said, waitMs);
	switch (status) {
		case 401:
			throw new Failure("sign-in", said);
		case 403:
			throw new Failure("rights", said);
		case 404:
		case 410:
			throw new Failure("gone", said);
		default:
			throw new Failure(status >= 500 ? "server" : "refused", said, waitMs);
	}
}

/** The wait that a `Retry-After` header asks for, in seconds or as a date; `undefined`: it asks for none. */
export function waitOf(header: string): number | undefined {
	const text = header.trim();
	if (/^\d+$/.test(text)) return Number(text) * 1_000;
	const at = Date.parse(text);
	return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

const headerOf = (answer: IncomingMessage) => (name: string) => String(answer.headers[name.toLowerCase()] ?? "");

async function wholeOf(answer: IncomingMessage): Promise<Buffer> {
	const pieces: Buffer[] = [];
	let size = 0;
	for await (const piece of answer as AsyncIterable<Buffer>) {
		size += piece.length;
		if (size > BYTES_MAX) {
			answer.destroy();
			throw Object.assign(new Error("too large"), { code: "too large" });
		}
		pieces.push(piece);
	}
	return Buffer.concat(pieces);
}
