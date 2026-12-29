// Pictures go to owners only, and nothing but a picture of a message leaves the Pi: no other file, no link to one, and
// nothing that a browser could run. A new one comes from an owner only, and replaces none.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, isChordError, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ids, owner, type PagePerson, person, type TestServer } from "@earendil-works/pi-roam/v1/testing";
import { HcImages, IMAGE_MAX } from "../own.ts";
import { chatServer } from "./chat-server.ts";

const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
const NAME = "img-1-abcdef.png";

let home: string;
let folder: string;
let host: TestServer;
const before = process.env.HERDR_APP_HOME;

beforeEach(async () => {
	home = await mkdtemp(join(tmpdir(), "hc-chat-"));
	folder = join(home, "data/chat-pane/images");
	await mkdir(folder, { recursive: true });
	await writeFile(join(folder, NAME), PNG);
	process.env.HERDR_APP_HOME = home;
	host = await chatServer(home);
});

afterEach(async () => {
	await host?.close(context);
	await rm(home, { recursive: true, force: true });
	if (before === undefined) delete process.env.HERDR_APP_HOME;
	else process.env.HERDR_APP_HOME = before;
});

const refusedAs = (code: string) => (error: unknown) => isChordError(error) && error.code === code;

const put = async (name: string, who: PagePerson | undefined, body: string | Uint8Array<ArrayBuffer>) => {
	const { status } = await fetch(`http://127.0.0.1:${host.port}/x/tenant.hc-chat/image/${name}`, {
		method: "PUT",
		headers: who === undefined ? {} : { authorization: `Bearer ${host.token(who)}` },
		body,
	});
	return status;
};

describe("a picture of a message", () => {
	it("is read by an owner, and not by another person or a session's agent", async () => {
		const read = (principal: PiRoamPrincipal) =>
			host.host.root(async (ctx) => (await ctx.get(HcImages, {})).read({ path: join(folder, NAME) }, ctx), context, {
				principal,
			});
		assert.deepEqual(await read(await owner(host, context)), { type: "image/png", bytes: new Uint8Array(PNG) });
		await assert.rejects(read(await person(host, { name: "Leo" }, context)), refusedAs("forbidden"));
		await assert.rejects(read({ kind: "worker", session: ids.session("s1") }), refusedAs("forbidden"));
	});

	it("is no file outside the folder, no link, no other kind of file, and none that is too large", async () => {
		await writeFile(join(home, NAME), PNG);
		await symlink(join(home, NAME), join(folder, "img-2-abcdef.png"));
		await writeFile(join(folder, "img-3-abcdef.png"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
		await writeFile(join(folder, "img-4-abcdef.png"), Buffer.concat([PNG, Buffer.alloc(IMAGE_MAX)]));
		await writeFile(join(folder, "secret.png"), PNG);
		const paths = [
			join(home, NAME),
			`${folder}/../../../${NAME}`,
			...["img-2-abcdef.png", "img-3-abcdef.png", "img-4-abcdef.png", "secret.png"].map((name) =>
				join(folder, name),
			),
		];
		await host.host.root(
			async (ctx) => {
				const { read } = await ctx.get(HcImages, {});
				for (const path of paths) await assert.rejects(read({ path }, ctx), refusedAs("invalid"), path);
			},
			context,
			{ principal: await owner(host, context) },
		);
	});
});

describe("a new picture", () => {
	it("takes a picture from an owner only, one time for each name, and no other file", async () => {
		const me = await owner(host, context);
		const leo = await person(host, { name: "Leo" }, context);
		const png = new Uint8Array(PNG);
		const now = Date.now();
		const statuses = {
			stranger: await put(`img-${now}-000001.png`, undefined, png),
			guest: await put(`img-${now}-000001.png`, leo, png),
			svg: await put(`img-${now}-000001.png`, me, "<svg xmlns='http://www.w3.org/2000/svg'/>"),
			otherName: await put("notes.png", me, png),
			outside: await put(`..%2Fimg-${now}-000001.png`, me, png),
			owner: await put(`img-${now}-000002.png`, me, png),
			again: await put(`img-${now}-000002.png`, me, png),
		};
		const { outside, ...others } = statuses;
		assert.ok(outside >= 400);
		assert.deepEqual(others, { stranger: 401, guest: 403, svg: 415, otherName: 404, owner: 200, again: 409 });
		assert.deepEqual(await readdir(join(host.dataDir, "tenant.hc-chat/images")), [`img-${now}-000002.png`]);
	});

	it("gets an address with the sign-in of the browser that asks, also when another one opened the page first", async () => {
		const me = await owner(host, context);
		const signedIn = () =>
			host.host.root(
				async (ctx) =>
					(await ctx.get(SignIns, {})).issue(
						{ ...me, provider: "test", subject: "owner", label: "test", kind: "browser" } as never,
						ctx,
					),
				context,
			);
		const [first, second] = [await signedIn(), await signedIn()];
		await host.host.root(
			async (firstCtx) => {
				// Held by the first browser while the second one asks: both share the object.
				await firstCtx.get(HcImages, {});
				const { url } = await host.host.root(
					async (ctx) => (await ctx.get(HcImages, {})).add({ type: "image/png" }, ctx),
					context,
					{ principal: { ...me, signIn: second.signIn } },
				);
				const revoked = await host.host.root(
					async (ctx) => (await ctx.get(SignIns, {})).revoke({ person: me.person, signIn: first.signIn }, ctx),
					context,
				);
				assert.equal(revoked, true);
				const { status } = await fetch(new URL(url, `http://127.0.0.1:${host.port}`), {
					method: "PUT",
					body: new Uint8Array(PNG),
				});
				assert.equal(status, 200);
			},
			context,
			{ principal: { ...me, signIn: first.signIn } },
		);
	});
});
