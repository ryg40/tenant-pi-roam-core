// The OpenViking memory, read only, through tenant-pi's own client (`packages/openviking-pi`). The client runs in a
// program of its own: the address and the key stay there.

import { homedir } from "node:os";
import { join } from "node:path";
import { type Programs, SourceFailure } from "./child.ts";
import { folder, plainFile } from "./rules.ts";

/**
 * The variables that decide the connection: the client's own list (`CONNECTION_ENV_VARS` in
 * `packages/openviking-pi/shared/credentials.mjs`) and the extra headers. Only this program gets them.
 */
const ENV = [
	"OPENVIKING_URL",
	"OPENVIKING_BASE_URL",
	"OPENVIKING_MCP_URL",
	"OPENVIKING_BEARER_TOKEN",
	"OPENVIKING_API_KEY",
	"OPENVIKING_ACCOUNT",
	"OPENVIKING_USER",
	"OPENVIKING_PEER_ID",
	"OPENVIKING_AUTH_MODE",
	"OPENVIKING_CREDENTIAL_SOURCE",
	"OPENVIKING_CREDENTIALS_SOURCE",
	"OPENVIKING_CLI_CONFIG_FILE",
	"OPENVIKING_CONFIG_FILE",
	"OPENVIKING_EXTRA_HEADERS",
];

/** The shortest value of an extra header that is taken out of an answer: a `1` or `true` is no secret. */
const SECRET_MIN = 8;

/** The most notes of a search. */
const NOTES_MAX = 10;

/** The longest short text of a found note. */
const SHORT_MAX = 600;

/** The longest text of one note. */
const NOTE_MAX = 30_000;

/** The time of one request to the memory server. */
const REQUEST_MS = 15_000;

/**
 * Asks one of three requests, none of which writes. The home folder decides the configuration, never the session's
 * folder: a file in a workspace could name another server, and the key would go there. An error text of the server or
 * of the client is left out, and the key and the values of the extra headers are taken out of whatever else is answered.
 */
const ASK = `
const { loadConfig } = await load(input.folder + "/config.ts");
const { OVClient } = await load(input.folder + "/client.ts");
const config = loadConfig(input.home);
const client = new OVClient(config);
const request = {
	status: ["/api/v1/system/status", undefined],
	find: ["/api/v1/search/find", { method: "POST", body: JSON.stringify({ query: input.query, target_uri: "viking://~/memories", limit: ${NOTES_MAX}, score_threshold: 0 }) }],
	read: ["/api/v1/content/read?uri=" + encodeURIComponent(input.uri ?? ""), undefined],
}[input.ask];
const { ok, status, result } = await client.fetchJSON(request[0], request[1], { timeoutMs: ${REQUEST_MS} });
let headers = {};
try { headers = JSON.parse(process.env.OPENVIKING_EXTRA_HEADERS ?? "{}") ?? {}; } catch { /* The client sends none then. */ }
// Each word too: an answer can hold the token of "Basic <token>" alone.
const words = Object.values(headers).flatMap((value) => [String(value).trim(), ...String(value).split(/\\s+/)]);
const hidden = [config.apiKey, ...words.filter((word) => word.length >= ${SECRET_MIN})]
	.filter((key) => typeof key === "string" && key !== "")
	.sort((a, b) => b.length - a.length);
const clean = (value) => hidden.reduce((text, key) => text.replaceAll(key, "[key]"), String(value ?? ""));
if (!ok) answer({ kind: "failed", status: Number(status) || 0 });
else if (input.ask === "find") {
	const found = Array.isArray(result?.memories) ? result.memories : [];
	answer({ kind: "found", notes: found.slice(0, ${NOTES_MAX}).map((note) => ({
		uri: clean(note.uri),
		text: clean(note.abstract || note.overview).slice(0, ${SHORT_MAX}).toWellFormed(),
		score: typeof note.score === "number" ? note.score : null,
	})) });
} else if (input.ask === "read") {
	const text = clean(typeof result === "string" ? result : result?.content);
	answer({ kind: "note", text: text.slice(0, ${NOTE_MAX}).toWellFormed(), cut: text.length > ${NOTE_MAX} });
} else answer({ kind: "ready" });
`;

/** A note as a search found it. */
export type Found = { readonly uri: string; readonly text: string; readonly score: number | null };

type Answer =
	| { readonly kind: "failed"; readonly status: number }
	| { readonly kind: "found"; readonly notes: readonly Found[] }
	| { readonly kind: "note"; readonly text: string; readonly cut: boolean }
	| { readonly kind: "ready" };

type Ask =
	| { readonly ask: "status" }
	| { readonly ask: "find"; readonly query: string }
	| { readonly ask: "read"; readonly uri: string };

async function ask(programs: Programs, source: string | undefined, what: Ask): Promise<Answer> {
	const client = join(folder(source), "packages/openviking-pi");
	for (const file of ["config.ts", "client.ts"]) await plainFile(join(client, file));
	const answer = (await programs.run({
		script: ASK,
		input: { folder: client, home: homedir(), ...what },
		env: ENV,
		timeoutMs: REQUEST_MS + 5_000,
	})) as Answer;
	if (answer.kind !== "failed") return answer;
	if (answer.status === 0) throw new SourceFailure("the memory server gives no answer");
	if (answer.status === 401 || answer.status === 403) throw new SourceFailure("the memory server refuses the key");
	if (answer.status === 404) throw new SourceFailure("the memory server has no such note");
	throw new SourceFailure(`the memory server answers with the status ${answer.status}`);
}

/** Whether the memory server answers and takes the key. */
export async function checkMemory(programs: Programs, source: string | undefined): Promise<void> {
	await ask(programs, source, { ask: "status" });
}

/** The notes that are near `query` in their meaning. */
export async function searchMemory(programs: Programs, source: string | undefined, query: string): Promise<Found[]> {
	const answer = await ask(programs, source, { ask: "find", query });
	return answer.kind === "found" ? answer.notes.filter(({ uri }) => isNote(uri)) : [];
}

/** The text of the note at `uri`. */
export async function readMemory(programs: Programs, source: string | undefined, uri: string) {
	if (!isNote(uri)) throw new SourceFailure("this address is no note that agents may read");
	const answer = await ask(programs, source, { ask: "read", uri });
	return answer.kind === "note" ? { text: answer.text, cut: answer.cut } : { text: "", cut: false };
}

/** Whether `uri` is a note: not of the store of private values, and with no step to a folder above. */
function isNote(uri: string): boolean {
	const steps = uri.replace(/^viking:\/\//, "").split("/");
	return uri.startsWith("viking://") && !steps.some((step) => step === ".." || step.toLowerCase() === "privacy");
}
