// The shared file that names a copy of the extension of Pi, in a temporary data home.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { shareExtension } from "../pi-extension.ts";

const { XDG_DATA_HOME } = process.env;
let home: string;
let shared: string;
/** The folder `extension/` of the plugin. */
let source: string;
/** The data and the state of the usual Pi Roam. */
let usual: readonly [data: string, state: string];

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "pi-extension-"));
	process.env.XDG_DATA_HOME = join(home, "share");
	shared = join(home, "share", "tenant.hc-start", "pi-chat.ts");
	source = join(home, "extension");
	usual = [join(home, "share", "pi", "pis", "default"), join(home, "state", "pi", "pis", "default")];
	await mkdir(source);
	await writeFile(join(source, "pi-chat.ts"), 'export default "one";');
});

afterEach(async () => {
	if (XDG_DATA_HOME === undefined) delete process.env.XDG_DATA_HOME;
	else process.env.XDG_DATA_HOME = XDG_DATA_HOME;
	await rm(home, { recursive: true, force: true });
});

describe("the shared file of the extension", () => {
	it("gives the newest version, also after an update of the plugin", async () => {
		/** What a Pi loads that starts now. */
		const loaded = async () => {
			const code = `import extension from "${pathToFileURL(shared)}"; process.stdout.write(extension);`;
			return (await promisify(execFile)(process.execPath, ["--input-type=module", "--eval", code])).stdout;
		};
		await shareExtension(...usual, source);
		assert.equal(await loaded(), "one");
		await writeFile(join(source, "pi-chat.ts"), 'export default "two";');
		await shareExtension(...usual, source);
		// Also when the person deleted the data of Pi Roam, or an older version took its place.
		await rm(usual[0], { recursive: true, force: true });
		assert.equal(await loaded(), "two");
	});

	it("does not take the place of a file, a link or a folder of the person", async () => {
		// The log of the server shows the error, so it names the file.
		const refused = () =>
			assert.rejects(shareExtension(...usual, source), ({ message }: Error) => message.includes(shared));
		await shareExtension(...usual, source);
		const ours = join(home, "ours.ts");
		await writeFile(ours, await readFile(shared));
		await rm(shared);

		await writeFile(shared, "// mine");
		await refused();
		assert.equal(await readFile(shared, "utf8"), "// mine");
		await rm(shared);

		// Also a link to a file that has our first line.
		await symlink(ours, shared);
		await refused();
		assert.equal(await readlink(shared), ours);
		await rm(shared);

		await mkdir(shared);
		await writeFile(join(shared, "mine"), "");
		await refused();
		assert.deepEqual(await readdir(shared), ["mine"]);
	});

	it("is not written by a Pi Roam with --dir or with another name", async () => {
		const [data, state] = usual;
		await shareExtension(data, data, source);
		await shareExtension(join(dirname(data), "second"), join(dirname(state), "second"), source);
		assert.deepEqual(await readdir(home), ["extension"]);
	});
});
