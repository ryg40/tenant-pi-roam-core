// The documents of tickets, against a real Git repository and stand-ins for the Jira board and the plugin that names the
// repositories: a commit takes only its own file along, no other text is overwritten, and issues need none of this.

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { readDocument } from "../documents.ts";
import { type DraftId, IssueDesk } from "../own.ts";
import { DocumentDesk } from "../own-documents.ts";
import { SITE, standInBoard } from "./stand-in-board.ts";
import { standInPlaces } from "./stand-in-places.ts";
import { standInTracker } from "./stand-in-tracker.ts";
import { REPOSITORY, world } from "./world.ts";

/** A stand-in for the Jira board with one ticket. */
function boardWithTicket() {
	const board = standInBoard();
	const { key: ticket, links } = board.add({
		...{ project: { site: SITE, id: "10000" }, draft: { property: "x", id: "0" }, account: "Mo", type: "10003" },
		...{ title: "Renew the certificate", description: "It ends soon.", epic: null, sprint: null, fields: [] },
	});
	return { board, ticket, links };
}

const ORIGIN = "http://pi.example.com";
const PATH = "docs/shop/demo-1-renew-the-certificate.md";

it("commits only the document, also when another file is staged, and links it in Jira", async () => {
	const { board, ticket, links } = boardWithTicket();
	const places = await standInPlaces();
	const pi = await world({}, board, undefined, undefined, places);
	try {
		await places.write("notes.md", "Not finished.\n");
		await places.git("add", "notes.md");
		await pi.asOwner(async ({ ctx }) => {
			const documents = await ctx.get(DocumentDesk, {});
			const to = { kind: "new", repository: "shop" } as const;
			const order = {
				site: SITE,
				ticket,
				origin: ORIGIN,
				title: "Renew the certificate",
				text: "## What was done",
				to,
			};
			assert.deepEqual(await documents.save(order, ctx), { kind: "saved", path: PATH, link: { kind: "done" } });
		});
		assert.equal((await places.git("show", "--name-only", "--format=", "HEAD")).trim(), PATH);
		assert.equal((await places.git("diff", "--cached", "--name-only")).trim(), "notes.md");
		assert.deepEqual([...links.values()], [`${ORIGIN}/-/~doc/ops-docs/${PATH}`]);
	} finally {
		await pi.close();
		await places.remove();
	}
});

it("does not overwrite a document that changed after the form opened", async () => {
	const { board, ticket } = boardWithTicket();
	const places = await standInPlaces();
	const pi = await world({}, board, undefined, undefined, places);
	try {
		await places.write(PATH, "# Renew the certificate\n\n## What was done\n\nNot written yet.\n");
		await pi.asOwner(async ({ ctx }) => {
			const documents = await ctx.get(DocumentDesk, {});
			const { file } = await documents.open({ ticket, path: PATH }, ctx);
			assert(file !== null);
			const theirs = "# Renew the certificate\n\n## What was done\n\n1. An agent did it.\n";
			await places.write(PATH, theirs);
			const to = { kind: "file", path: PATH, version: file.version } as const;
			const order = { site: SITE, ticket, origin: ORIGIN, title: file.title, text: "Mine", to };
			assert.deepEqual(await documents.save(order, ctx), { kind: "refused", why: "changed" });
			assert.equal(await readFile(join(places.folder, PATH), "utf8"), theirs);
		});
	} finally {
		await pi.close();
		await places.remove();
	}
});

it("writes and commits nothing when a remote is not proven private", async () => {
	const { board, ticket } = boardWithTicket();
	const places = await standInPlaces();
	const tracker = await standInTracker();
	// Its tracker says that the first remote is private. At the port of the second one another server can answer.
	const trackers = { "git.example.com": { kind: "forgejo", api: `${tracker.url}/api/v1` } };
	const pi = await world({ trackers }, board, undefined, undefined, places);
	try {
		await places.git("remote", "add", "origin", "https://git.example.com/acme/shop.git");
		await places.git("remote", "add", "copy", "https://git.example.com:8443/acme/shop.git");
		const text = "# Renew the certificate\n\n## What was done\n\n1. An agent did it.\n";
		await places.write(PATH, text);
		const before = await places.git("rev-parse", "HEAD");
		await pi.asOwner(async ({ ctx }) => {
			const documents = await ctx.get(DocumentDesk, {});
			const { file, barred } = await documents.open({ ticket, path: PATH }, ctx);
			assert(barred?.kind === "unproved");
			assert.equal(barred.remote, "git.example.com:8443/acme/shop");
			const at = { site: SITE, ticket, origin: ORIGIN };
			const to = { kind: "file", path: PATH, version: file!.version } as const;
			assert.equal((await documents.save({ ...at, title: "Mine", text: "Mine", to }, ctx)).kind, "barred");
			assert.equal((await documents.finish({ ...at, path: PATH }, ctx)).kind, "barred");
		});
		assert.equal(await readFile(join(places.folder, PATH), "utf8"), text);
		assert.equal(await places.git("rev-parse", "HEAD"), before);
	} finally {
		await pi.close();
		await tracker.stop();
		await places.remove();
	}
});

it("writes nothing through a folder that is a link out of the repository", async () => {
	const { board, ticket } = boardWithTicket();
	const places = await standInPlaces();
	const outside = await mkdtemp(join(tmpdir(), "outside-"));
	const pi = await world({}, board, undefined, undefined, places);
	try {
		const theirs = "# Renew the certificate\n\nOf somebody else.\n";
		const file = join(outside, PATH.slice("docs/".length));
		await mkdir(join(outside, "shop"));
		await writeFile(file, theirs);
		await symlink(outside, join(places.folder, "docs"));
		await pi.asOwner(async ({ ctx }) => {
			const documents = await ctx.get(DocumentDesk, {});
			const { version } = await readDocument(places.folder, PATH);
			const to = { kind: "file", path: PATH, version } as const;
			const order = { site: SITE, ticket, origin: ORIGIN, title: "Mine", text: "Mine", to };
			await assert.rejects(documents.save(order, ctx));
		});
		assert.equal(await readFile(file, "utf8"), theirs);
	} finally {
		await pi.close();
		await places.remove();
		await rm(outside, { recursive: true, force: true });
	}
});

it("are not there without the plugin that shows them, and an issue is made as before", async () => {
	const { board, ticket } = boardWithTicket();
	const tracker = await standInTracker();
	const trackers = { "git.example.com": { kind: "forgejo", api: `${tracker.url}/api/v1` } };
	const pi = await world({ trackers }, board);
	try {
		await pi.asOwner(async ({ ctx }) => {
			const documents = await ctx.get(DocumentDesk, {});
			assert.deepEqual(await documents.of({ ticket }, ctx), { kind: "off" });
			const issues = await ctx.get(IssueDesk, {});
			const id = crypto.randomUUID() as DraftId;
			const order = { site: SITE, id, ticket, repository: REPOSITORY, title: "Renew it", text: "" };
			assert.equal((await issues.make(order, ctx)).kind, "made");
		});
	} finally {
		await pi.close();
		await tracker.stop();
	}
});
