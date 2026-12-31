// Where servr is on this computer: a kit that only a profile of Pi names is found, and a setting wins over it.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { hasServr, servrOn } from "../store-host.ts";

const NAMES = ["HOME", "PATH", "XDG_CONFIG_HOME"] as const;
const saved = NAMES.map((name) => [name, process.env[name]] as const);
let home: string;

before(async () => {
	home = await mkdtemp(join(tmpdir(), "servr-here-"));
	Object.assign(process.env, { HOME: home, PATH: join(home, "bin"), XDG_CONFIG_HOME: join(home, ".config") });
});

after(async () => {
	for (const [name, value] of saved) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
	await rm(home, { recursive: true, force: true });
});

it("finds the kit of a profile without a program, and a setting wins", async () => {
	assert.equal(await hasServr(undefined), false, "an empty home");

	const kit = join(home, "kit");
	const servr = join(kit, "packages/servr");
	await mkdir(join(servr, "server"), { recursive: true });
	await writeFile(join(servr, "server/walkr_front.py"), "");
	const profile = join(home, ".pi/profiles/mine");
	await mkdir(profile, { recursive: true });
	const packages = ["npm:other@1.0.0", join(kit, "packages/tenantext")];
	await writeFile(join(profile, "settings.json"), JSON.stringify({ packages }));

	assert.equal(await hasServr(undefined), true);
	assert.equal(await servrOn(null, undefined), servr);
	assert.equal(await servrOn(null, "/configured"), "/configured");
	assert.equal(await servrOn("store.example", undefined), "", "a folder of this computer says nothing about another");
});
