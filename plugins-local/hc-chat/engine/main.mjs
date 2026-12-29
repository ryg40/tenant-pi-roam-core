// The chat engine: reads the sessions of the agents in the terminals of hc, and types for the owner. It has no window
// and no network port, and `bridge.ts` starts it as a child program:
//   main.mjs list | terminals | screen <address> | stream <address> | history <address> <created-ms> <index>
// Standard output holds only JSON lines. Each other text goes to standard error.
//
// From the chat bridge of a fork of Herdr (Apache-2.0, see LICENSE), changed for Pi Roam.

import { Console } from "node:console";
import { history } from "./history.mjs";
import { listDocument, terminalsDocument } from "./list.mjs";
import { BridgeError, DocumentOutput, StreamOutput } from "./output.mjs";
import { screenDocument } from "./screen.mjs";
import { runStream } from "./stream.mjs";

const USAGE =
	"usage: main.mjs list | terminals | stream <address> | screen <address> | history <address> <created-ms> <index>";

/** The modes without an address. */
const WHOLE = ["list", "terminals"];

const STOP_SIGNALS = ["SIGTERM", "SIGINT", "SIGHUP"];

async function main([mode, address, ...more]) {
	globalThis.console = new Console(process.stderr);
	const output = mode === "stream" || mode === "history" ? new StreamOutput(address) : new DocumentOutput();
	try {
		if (more.length !== (mode === "history" ? 2 : 0) || WHOLE.includes(mode) !== (address === undefined))
			throw new BridgeError("usage", USAGE, 2);
		switch (mode) {
			case "list":
				output.write(await untilStopped((signal) => listDocument(signal)));
				break;
			case "terminals":
				output.write(await untilStopped((signal) => terminalsDocument(signal)));
				break;
			case "screen":
				output.write(await untilStopped((signal) => screenDocument(address, signal)));
				break;
			case "history":
				await untilStopped((signal) => history(address, more[0], Number(more[1]), output, signal));
				break;
			case "stream":
				await runStream(address, output);
				break;
			default:
				throw new BridgeError("usage", USAGE, 2);
		}
	} catch (error) {
		if (!(error instanceof BridgeError)) console.error(error);
		await output.fail(error);
	}
}

/**
 * Runs a mode with a signal that aborts when the engine shall stop: the mode then ends its programs and waits for them.
 * The handlers stay for that time, so a second signal does not leave a program behind.
 */
async function untilStopped(run) {
	const stop = new AbortController();
	const onStop = () => stop.abort(new BridgeError("stopped", "The chat engine got a signal to stop."));
	for (const name of STOP_SIGNALS) process.on(name, onStop);
	try {
		const value = await run(stop.signal);
		stop.signal.throwIfAborted();
		return value;
	} finally {
		for (const name of STOP_SIGNALS) process.off(name, onStop);
	}
}

await main(process.argv.slice(2));
