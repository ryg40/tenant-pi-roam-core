// The plugin on a real server over a scratch home, for the tests.

import assert from "node:assert/strict";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { owner, person, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { type Accounts, AgentSetup, type Setup } from "../own.ts";
import { type More, scratchHome } from "./scratch-home.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** Starts it with `more` in the home. */
export async function startSetup(more?: More) {
	const folder = await mkdtemp(join(tmpdir(), "configuratr-"));
	const home = await scratchHome(folder, more);
	// A copy without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	const plugin = join(folder, "plugin");
	await cp(ROOT, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	const server = await testServer({ plugins: [plugin] }, context);
	const me = await owner(server, context);
	return {
		folder,
		home,
		server,
		leo: await person(server, { name: "Leo" }, context),
		/** Runs `body` with the setup, held as the owner once it was read. */
		asOwner: <T>(body: (held: Reference<typeof AgentSetup>, setup: Setup, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
			server.host.root(
				async (ctx) => {
					const held = await ctx.get(AgentSetup, {});
					const read = await until(held.read, ({ kind }) => kind !== "reading", within("the setup", ctx));
					assert.equal(read.kind, "read", JSON.stringify(read));
					return await body(held, read.kind === "read" ? read.value : assert.fail(), ctx);
				},
				context,
				{ principal: me },
			),
		close: async () => {
			await server.close(context);
			home.restore();
			await rm(folder, { recursive: true, force: true });
		},
	};
}

/** The setup as `held` reads it now. */
export async function readAgain(held: Reference<typeof AgentSetup>, ctx: Ctx<PiRoamPrincipal>): Promise<Setup> {
	await held.refresh(ctx);
	const read = held.read.value;
	return read.kind === "read" && read.failure === null ? read.value : assert.fail(JSON.stringify(read));
}

/** Waits for `held.accounts` to finish reading and returns its value. */
export async function readAccountsNow(
	held: Reference<typeof AgentSetup>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<readonly Accounts[]> {
	const read = await until(held.accounts, ({ kind }) => kind !== "reading", within("the accounts", ctx));
	return read.kind === "read" && read.failure === null ? read.value : assert.fail(JSON.stringify(read));
}
