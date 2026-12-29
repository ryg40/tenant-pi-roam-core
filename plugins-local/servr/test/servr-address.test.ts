// servr's public address: only an https address in its configuration counts.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { originHere } from "../servr-address.ts";

const xdg = process.env.XDG_CONFIG_HOME;
let folder: string;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "servr-address-"));
	await mkdir(join(folder, "tenant-servr"));
	process.env.XDG_CONFIG_HOME = folder;
});

after(async () => {
	if (xdg === undefined) delete process.env.XDG_CONFIG_HOME;
	else process.env.XDG_CONFIG_HOME = xdg;
	await rm(folder, { recursive: true, force: true });
});

it("takes an https address and nothing else", async () => {
	assert.equal(await originHere(), null, "no file");
	const read = async (config: unknown) => {
		await writeFile(join(folder, "tenant-servr", "config.json"), JSON.stringify(config));
		return originHere();
	};
	assert.equal(await read({ publicOrigin: "https://servr.example" }), "https://servr.example");
	assert.equal(await read({ publicOrigin: "HTTPS://Servr.example" }), "https://servr.example");
	assert.equal(await read({}), null);
	assert.equal(await read({ publicOrigin: "http://servr.example" }), null);
});
