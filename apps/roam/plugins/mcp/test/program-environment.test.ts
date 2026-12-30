// The environment that a tool server of the settings starts with as a program on This device (`connection.ts`): the
// server's, but for the variables that a plugin's config file names as its keys. On a test server, as the names come
// from a plugin's declaration and its file, which the base reads.

import assert from "node:assert/strict";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { makeThing, Things } from "@earendil-works/pi-roam/v1/server";
import { ids, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { atEnd } from "../../../test/case-end.ts";
import { onlyBuiltIns } from "../../../test/support.ts";
import { McpConnection } from "../connection.ts";
import { type McpServerId, McpServerKind } from "../contract.ts";

/** The test plugin whose config file names a variable with a key. */
const CONFIG_PROBE = fileURLToPath(new URL("../../../test/plugins/config-probe/", import.meta.url));

/** The fake server as a program: its tool `variable` answers a variable of its environment. */
const PROGRAM = fileURLToPath(new URL("./stdio-server.ts", import.meta.url));

/** The server's variables in this case: the key that the plugin's file names, and another one. */
const VARIABLES = { ROAM_TEST_KEY: "of the plugin", ROAM_TEST_OTHER: "of the owner" };

it("a program has the server's variables, but not the one a plugin's config file names as its key", async (t) => {
	Object.assign(process.env, VARIABLES);
	atEnd(t, () => {
		for (const name of Object.keys(VARIABLES)) delete process.env[name];
	});
	const dataDir = await realpath(await mkdtemp(join(tmpdir(), "pi-roam-mcp-env-")));
	atEnd(t, () => rm(dataDir, { recursive: true, force: true }));
	await writeFile(join(dataDir, "roam-test-config-probe.json"), '{ "key": "$ROAM_TEST_KEY" }');
	const leaveOut = onlyBuiltIns("mcp", "auth", "backup", "environments", "secrets");
	const server = await testServer({ dataDir, plugins: [CONFIG_PROBE], leaveOut }, context);
	atEnd(t, () => server.close(context));

	const things = await server.host.get(Things, {}, context);
	const { thing } = await makeThing(
		things,
		McpServerKind,
		{
			workspace: await things.pi({}, context),
			name: "Program",
			input: { transport: { kind: "stdio", command: process.execPath, args: [PROGRAM] } },
			by: { kind: "plugin", plugin: ids.plugin("test.maker") },
		},
		context,
	);
	const connection = await server.host.get(McpConnection, { server: thing as McpServerId }, context);
	await until(connection.status, ({ kind }) => kind === "connected", within("connected", context));
	const variable = (name: string) => connection.call({ tool: "variable", arguments: { text: name } }, context);
	assert.deepEqual(await variable("ROAM_TEST_OTHER"), { content: [{ type: "text", text: "of the owner" }] });
	assert.deepEqual(await variable("ROAM_TEST_KEY"), { content: [{ type: "text", text: "" }] });
});
