// What an owner can lose here, on a real server with real repositories: a file from outside of a repository, a file that
// Git ignores, the documents in the hands of another person, and Pi Roam in the hands of an HTML document. And an address
// must not open the repository of another one.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	isChordError,
	type PiRoamPrincipal,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import { callerKey } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, person, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { withTilde } from "../config.ts";
import { Places } from "../contract.server.ts";
import { folderFor } from "../operations.ts";
import { Docs, type Scripts } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SECRET = "the secret of another folder";
const HTML = "<h1>Page</h1><script>top.document.title = 'taken'</script>";

/** Two repositories with one name, and one whose folder has the name that a counter would give. */
const TWINS = ["more/twin", "more/twin~2", "git/twin"];

let folder: string;
let repository: string;
/** The name of that repository: its whole folder, as two folders are configured. */
let shop: string;
/** The name of the repository for operations. */
let operations: string;
let server: TestServer;
/** The machine's owner with a sign-in, as their browser has. */
let me: PiRoamPrincipal;
let leo: PiRoamPrincipal;

const git = (...args: string[]) =>
	execFileSync("git", ["-c", "user.name=Ada", "-c", "user.email=ada@example.com", ...args], { cwd: repository });

const put = async (path: string, text: string) => {
	await mkdir(dirname(join(folder, path)), { recursive: true });
	await writeFile(join(folder, path), text);
};

before(async () => {
	folder = await realpath(await mkdtemp(join(tmpdir(), "docsite-")));
	repository = join(folder, "git/shop");
	shop = withTilde(repository);
	await put("outside/secret.md", `# ${SECRET}`);
	await put("outside/secret.png", SECRET);
	await put("outside/deep/secret.md", `# ${SECRET}`);
	await put("git/shop/README.md", "# Shop");
	await put("git/shop/docs/page.html", HTML);
	await put("git/shop/docs/moved/secret.md", "# Moved later");
	await put("git/shop/docs/swapped.md", "# Swapped later");
	await put("git/shop/docs/forced.md", "# Forced");
	await put("git/shop/docs/draft.md", "# Not added yet");
	await put("git/shop/docs/private/plan.md", "# Plan");
	await put("git/shop/.local/docs/note.md", "# Note");
	await put("git/shop/.env", SECRET);
	await symlink(join(folder, "outside/secret.md"), join(repository, "docs/link.md"));
	await symlink(join(folder, "outside/secret.png"), join(repository, "docs/link.png"));
	git("init", "--quiet");
	git("add", "--all", "--", ":!docs/draft.md", ":!docs/private", ":!.local", ":!.env");
	await put("git/shop/.gitignore", "private/\n.local/\n.env\nforced.md\n");
	git("commit", "--quiet", "--message", "first");
	// After Git listed them as files, a folder and a file become links that lead out.
	await rename(join(repository, "docs/moved"), join(folder, "was-moved"));
	await symlink(join(folder, "outside/deep"), join(repository, "docs/moved"));
	await rm(join(repository, "docs/swapped.md"));
	await symlink("../../../outside/secret.md", join(repository, "docs/swapped.md"));
	// And a whole repository that is a link. Without the check of links it would open.
	await put("outside/README.md", `# ${SECRET}`);
	execFileSync("git", ["init", "--quiet"], { cwd: join(folder, "outside") });
	await symlink(join(folder, "outside"), join(folder, "git/away"));

	for (const path of TWINS) {
		await put(`${path}/README.md`, `# ${path}`);
		execFileSync("git", ["init", "--quiet"], { cwd: join(folder, path) });
		execFileSync("git", ["add", "--all"], { cwd: join(folder, path) });
	}

	operations = withTilde(join(folder, "git/ops-docs"));
	await put(`git/ops-docs/${folderFor(shop)}/harb-36-renew.md`, "# Renew the certificate");
	await put(`git/ops-docs/${folderFor(withTilde(join(folder, "git/twin")))}/harb-37-move.md`, "# Move");
	await put("git/ops-docs/docs/no-repository/harb-38-order.md", "# Order");
	execFileSync("git", ["init", "--quiet"], { cwd: join(folder, "git/ops-docs") });
	execFileSync("git", ["add", "--all"], { cwd: join(folder, "git/ops-docs") });

	const folders = [join(folder, "git"), join(folder, "more")];
	await put("config/tenant.docsite.json", JSON.stringify({ folders, operations }));
	// A copy without `node_modules`: the Pi Roam in there holds plugins, and no plugin may lie inside another.
	const plugin = join(folder, "plugin");
	await cp(ROOT, plugin, { recursive: true, filter: (path) => basename(path) !== "node_modules" });
	server = await testServer(
		{ plugins: [plugin], bases: "installed", admin: { folder: join(folder, "config") } },
		context,
	);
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
});

after(async () => {
	await server?.close(context);
	await rm(folder, { recursive: true, force: true });
});

const asOwner = <T>(body: (docs: Reference<typeof Docs>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
	server.host.root(async (ctx) => await body(await ctx.get(Docs, {}), ctx), context, { principal: me });

const paths = () =>
	asOwner(async (docs, ctx) => {
		const tree = await docs.tree({ repository: shop }, ctx);
		assert.ok(tree.kind === "tree");
		return tree.documents.map(({ path }) => path);
	});

describe("a path that leaves the repository", () => {
	it("is refused in each form, also when Git tracks a file of that name", async () => {
		await asOwner(async (docs, ctx) => {
			const at = { repository: shop, known: "" };
			assert.equal((await docs.document({ ...at, path: "README.md" }, ctx)).kind, "markdown");
			for (const path of [
				"../../outside/secret.md",
				"docs/../../../outside/secret.md",
				join(folder, "outside/secret.md"),
				"docs/link.md",
				"docs/swapped.md",
				"docs/moved/secret.md",
			])
				assert.equal((await docs.document({ ...at, path }, ctx)).kind, "not", path);
			for (const path of ["../../outside/secret.png", "docs/link.png"])
				assert.equal((await docs.picture({ repository: shop, path }, ctx)).kind, "not", path);
			for (const path of ["git/away", "git/..", "git/../outside", "git/shop/.."])
				assert.equal((await docs.tree({ repository: `${withTilde(folder)}/${path}` }, ctx)).kind, "not", path);
		});
	});

	it("is not in the list, and gives it no title", async () => {
		const shown = await paths();
		for (const path of ["docs/link.md", "docs/swapped.md", "docs/moved/secret.md"])
			assert.ok(!shown.includes(path), path);
	});
});

describe("repositories with one name", () => {
	it("open by their whole folders only, also after one of them went away", async () => {
		await asOwner(async (docs, ctx) => {
			const list = await docs.repositories({}, ctx);
			assert.ok(list.kind === "repositories");
			for (const path of TWINS) {
				const at = list.repositories.find((each) => each.folder === withTilde(join(folder, path)));
				assert.ok(at !== undefined, path);
				const read = await docs.document({ repository: at.name, path: "README.md", known: "" }, ctx);
				assert.ok(read.kind === "markdown" && read.text === `# ${path}`, path);
			}
			assert.equal((await docs.tree({ repository: "twin" }, ctx)).kind, "not");
			await rename(join(folder, "more/twin"), join(folder, "archived"));
			assert.equal((await docs.tree({ repository: "twin" }, ctx)).kind, "not");
		});
	});
});

describe("a document of operations", () => {
	it("shows at its repository only, and in the repository for operations", async () => {
		await asOwner(async (docs, ctx) => {
			/** The names of the documents of operations that the tree of `repository` shows, its own ones and its part. */
			const shownIn = async (repository: string) => {
				const tree = await docs.tree({ repository }, ctx);
				assert.ok(tree.kind === "tree");
				return [...tree.documents, ...(tree.operations?.documents ?? [])]
					.map(({ path }) => basename(path))
					.filter((name) => name.startsWith("harb-"))
					.sort();
			};
			assert.deepEqual(await shownIn(shop), ["harb-36-renew.md"]);
			assert.deepEqual(await shownIn(withTilde(join(folder, "git/twin"))), ["harb-37-move.md"]);
			assert.deepEqual(await shownIn(withTilde(join(folder, "more/twin~2"))), []);
			assert.deepEqual(await shownIn(operations), ["harb-36-renew.md", "harb-37-move.md", "harb-38-order.md"]);
		});
	});
});

describe("a file that Git ignores or does not track", () => {
	it("is not in the list and cannot be read", async () => {
		const shown = await paths();
		assert.ok(shown.includes("README.md"));
		await asOwner(async (docs, ctx) => {
			for (const path of [
				"docs/private/plan.md",
				"docs/forced.md",
				"docs/draft.md",
				".local/docs/note.md",
				".env",
			]) {
				assert.ok(!shown.includes(path), path);
				assert.equal((await docs.document({ repository: shop, path, known: "" }, ctx)).kind, "not", path);
			}
		});
	});
});

const frameUrl = (scripts: Scripts) =>
	asOwner(async (docs, ctx) => {
		const frame = await docs.frame({ repository: shop, path: "docs/page.html", scripts }, ctx);
		assert.ok(frame.kind === "frame");
		return new URL(frame.url, `http://127.0.0.1:${server.port}`);
	});

/** What a browser sends with the request of a frame in the Pi's page. */
const IN_FRAME = { "sec-fetch-dest": "iframe", "sec-fetch-site": "same-origin" };

describe("who is no owner", () => {
	it("gets no list, no document and no frame", async () => {
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			await assert.rejects(
				server.host.root(async (ctx) => void (await ctx.get(Docs, {})), context, { principal }),
				(error) => isChordError(error) && error.code === "forbidden",
			);
		const { origin, pathname } = await frameUrl("off");
		const headers = { ...IN_FRAME, authorization: `Bearer ${server.token(leo)}` };
		assert.equal((await fetch(`${origin}${pathname}`, { headers })).status, 403);
		assert.equal((await fetch(`${origin}${pathname}`, { headers: IN_FRAME })).status, 401);
	});
});

describe("the places of the repositories, for other plugins", () => {
	it("are for owners only", async () => {
		/** Both calls of the contract for `principal`, by the server part of another plugin. */
		const asked = (principal: PiRoamPrincipal) =>
			server.host.root(async (ctx) => {
				const places = await ctx.get(Places, { callerKey: callerKey(principal) });
				return await Promise.allSettled([places.read(ctx), places.address({ name: shop, path: "docs/a.md" }, ctx)]);
			}, context);
		for (const { status } of await asked(me)) assert.equal(status, "fulfilled");
		for (const principal of [leo, { kind: "worker", session: ids.session("s1") } as const])
			for (const answer of await asked(principal))
				assert.ok(
					answer.status === "rejected" && isChordError(answer.reason) && answer.reason.code === "forbidden",
				);
	});
});

describe("an HTML document", () => {
	it("cannot reach Pi Roam or the network: its origin is its own, with and without its scripts", async () => {
		for (const scripts of ["off", "on"] as const) {
			const alone = await fetch(await frameUrl(scripts), { headers: { "sec-fetch-dest": "document" } });
			assert.equal(alone.status, 403);
			const answer = await fetch(await frameUrl(scripts), { headers: IN_FRAME });
			assert.equal(answer.status, 200);
			const policy = (answer.headers.get("content-security-policy") ?? "").split("; ");
			const sandbox = policy.find((each) => each.startsWith("sandbox"));
			assert.ok(sandbox !== undefined && !sandbox.includes("allow-same-origin"), sandbox);
			assert.equal(sandbox.includes("allow-scripts"), scripts === "on");
			assert.ok(policy.includes("default-src 'none'"));
			assert.ok(!policy.some((each) => /https?:|\*|'self'/.test(each) && !each.startsWith("frame-ancestors")));
		}
	});
});
