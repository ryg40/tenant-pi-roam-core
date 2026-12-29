// The projects on a real server: a save never writes over a version that the page did not see, no path leaves the
// folder of the projects, and nobody but an owner gets anything.

import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
	until,
} from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, type TestServer, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { openMedia } from "../folder.ts";
import { Project, Projects } from "../own.ts";
import { readProject, saveProject } from "../project-file.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

/** A name with what can go wrong in an address, a command or a path. */
const ODD = "Größe & 100% #1 (a+b) ?'x";

let scratch: string;
let videos: string;
let server: TestServer;
/** The machine's owner with a sign-in, as their browser has. */
let me: PiRoamPrincipal;
let leo: PiRoamPrincipal;

before(async () => {
	scratch = await mkdtemp(join(tmpdir(), "tutorial-maker-"));
	videos = join(scratch, "videos");
	const config = join(scratch, "config");
	await mkdir(config);
	await writeFile(join(config, "tenant.tutorial-maker.json"), JSON.stringify({ folder: videos }));
	// A copy without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	const plugin = join(scratch, "plugin");
	await cp(ROOT, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	server = await testServer({ plugins: [plugin], bases: "installed", admin: { folder: config } }, context);
	const named = await owner(server, context);
	const { signIn } = await server.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue(
				{ ...named, provider: "test", subject: "owner", label: "test", kind: "browser" } as never,
				ctx,
			),
		context,
	);
	me = { ...named, signIn };
	leo = await person(server, { name: "Leo" }, context);
	const made = await as(me, async (ctx) => (await ctx.get(Projects, {})).create({ name: ODD }, ctx));
	assert.deepEqual(made, { kind: "created", name: ODD });
	// Outside of the project, and links to it: what must never show.
	await writeFile(join(scratch, "secret.png"), "secret");
	await writeFile(join(videos, "secret.png"), "secret");
	await symlink(join(scratch, "secret.png"), join(videos, ODD, "captures/link.png"));
	await symlink(scratch, join(videos, "away"));
	await writeFile(join(scratch, "project.json"), "{}");
	await mkdir(join(videos, "links"));
	await symlink(scratch, join(videos, "links/captures"));
});

after(async () => {
	await server?.close(context);
	await rm(scratch, { recursive: true, force: true });
});

const as = <T>(principal: PiRoamPrincipal, body: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(body, context, { principal });

const withProject = <T>(
	name: string,
	body: (project: Reference<typeof Project>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) => as(me, async (ctx) => await body(await ctx.get(Project, { name }), ctx));

const address = (path: string) => new URL(path, `http://127.0.0.1:${server.port}`);

/** The address of `file` in the project `name`, signed for the owner. */
const fileAddress = (name: string, file: string) =>
	withProject(name, async (project, ctx) => address((await project.addresses({ files: [file] }, ctx))[0]!.url));

describe("a save", () => {
	it("keeps a change that came from the disk meanwhile, and says so", () =>
		withProject(ODD, async (project, ctx) => {
			const path = join(videos, ODD, "project.json");
			const first = await until(project.disk, (disk) => disk.kind === "text", within("the first text", ctx));
			assert.ok(first.kind === "text");
			const titled = (title: string) => JSON.stringify({ ...JSON.parse(first.text), title });
			const agents = titled("by an agent");
			await writeFile(path, agents);
			const mine = titled("by the person");
			assert.deepEqual(await project.save({ expected: first.stamp, text: mine }, ctx), { kind: "conflict" });
			assert.equal(await readFile(path, "utf8"), agents);
			// The version of the agent comes by itself, and over that one a save works.
			const second = await until(
				project.disk,
				(disk) => disk.kind === "text" && disk.text === agents,
				within("the text of the agent", ctx),
			);
			assert.ok(second.kind === "text");
			assert.equal((await project.save({ expected: second.stamp, text: mine }, ctx)).kind, "saved");
			assert.equal(await readFile(path, "utf8"), mine);
		}));

	it("without a file before writes nothing over one that came meanwhile, also when that one cannot be read", async () => {
		const folder = join(videos, "two");
		await mkdir(folder);
		assert.equal((await saveProject(folder, null, "first")).kind, "saved");
		assert.deepEqual(await saveProject(folder, null, "second"), { kind: "conflict" });
		assert.equal(await readFile(join(folder, "project.json"), "utf8"), "first");
		assert.deepEqual(await readdir(folder), ["project.json"]);
		const other = join(videos, "folder");
		await mkdir(join(other, "project.json"), { recursive: true });
		assert.deepEqual(await saveProject(other, null, "text"), { kind: "conflict" });
		assert.notDeepEqual(await readProject(other), await readProject(join(videos, "nothing")));
	});
});

describe("a path", () => {
	it("gives the files of the project, in parts, for a player", async () => {
		const url = await fileAddress(ODD, "captures/example.svg");
		assert.equal((await fetch(url)).status, 200);
		const part = await fetch(url, { headers: { range: "bytes=0-3" } });
		assert.equal(part.status, 206);
		assert.equal(await part.text(), "<svg");
	});

	it("cannot leave the folder of the projects, not by its name and not by a link", async () => {
		for (const [name, file] of [
			[ODD, "../secret.png"],
			[ODD, "captures/../../secret.png"],
			[ODD, "captures/link.png"],
			["..", "secret.png"],
			["away", "secret.png"],
			["links", "captures/secret.png"],
			[".", "secret.png"],
			["", "secret.png"],
		] as const) {
			const media = await openMedia(videos, name, file);
			await media?.handle.close();
			assert.equal(media, undefined, `${name} ${file}`);
		}
		// The same over the route, where the names arrive encoded.
		for (const [name, file] of [
			[ODD, "captures/link.png"],
			["away", "secret.png"],
		] as const)
			assert.equal((await fetch(await fileAddress(name, file))).status, 404, `${name} ${file}`);
	});

	it("shows no link among the files, and no file that is no picture or video", async () => {
		const old = new Date(Date.now() - 60_000);
		await utimes(join(videos, ODD, "captures/example.svg"), old, old);
		await withProject(ODD, async (project, ctx) => {
			const rows = await until(project.files, (now) => now.length > 0, within("the files", ctx));
			const files = rows.map(({ file }) => file);
			assert.ok(files.includes("captures/example.svg"));
			for (const hidden of ["captures/link.png", "project.json"]) assert.ok(!files.includes(hidden), hidden);
		});
	});

	it("of a new project or a save cannot leave it either", () =>
		as(me, async (ctx) => {
			const projects = await ctx.get(Projects, {});
			for (const name of ["../out", "/tmp/out", ".hidden", ".."])
				assert.equal((await projects.create({ name }, ctx)).kind, "refused", name);
			for (const name of ["away", ".."]) {
				const project = await ctx.get(Project, { name });
				assert.equal((await project.save({ expected: null, text: "out" }, ctx)).kind, "refused", name);
			}
			assert.equal(await readFile(join(scratch, "project.json"), "utf8"), "{}");
		}));
});

describe("who is not an owner", () => {
	it("gets no list and no project", async () => {
		const forbidden = (error: unknown) => isChordError(error) && error.code === "forbidden";
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const]) {
			await assert.rejects(
				as(principal, async (ctx) => void (await ctx.get(Projects, {}))),
				forbidden,
			);
			await assert.rejects(
				as(principal, async (ctx) => void (await ctx.get(Project, { name: ODD }))),
				forbidden,
			);
		}
	});

	it("gets no file, and cannot send one", async () => {
		const { origin, pathname } = await fileAddress(ODD, "captures/example.svg");
		const { url } = await withProject(ODD, (project, ctx) => project.host({ ending: "png" }, ctx));
		const place = address(url).pathname;
		const headers = { authorization: `Bearer ${server.token(leo)}` };
		assert.equal((await fetch(`${origin}${pathname}`, { headers })).status, 403);
		assert.equal((await fetch(`${origin}${pathname}`)).status, 401);
		assert.equal((await fetch(`${origin}${place}`, { method: "PUT", body: "x", headers })).status, 403);
		assert.equal((await fetch(`${origin}${place}`, { method: "PUT", body: "x" })).status, 401);
		assert.equal((await fetch(address(url), { method: "PUT", body: "x" })).status, 200);
		assert.equal(await readFile(join(videos, ODD, "host-1.png"), "utf8"), "x");
	});
});
