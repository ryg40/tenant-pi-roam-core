// The environment of what agents run in (`src/agent-env.ts`): on Windows a key's variable goes however the file and the
// environment spell it, as Windows finds it for the server either way; elsewhere two spellings are two variables.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withoutVariables } from "../src/agent-env.ts";

describe("the environment without the keys", () => {
	it("takes a name in any case on Windows, and only as it is spelled elsewhere", () => {
		const env = { Acme_Token: "key", Path: "C:\\bin" };
		const names = new Set(["ACME_TOKEN"]);
		assert.deepEqual(withoutVariables(env, names, "win32"), { Path: "C:\\bin" });
		assert.deepEqual(withoutVariables(env, names, "linux"), env);
	});
});
