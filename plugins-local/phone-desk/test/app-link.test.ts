// The public phone-desk info route and Android sign-in link page through the real `server.ts` registration.

import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { MySignIns } from "@earendil-works/pi-roam/v1/sign-in";
import { owner, type TestServer, testServer } from "@earendil-works/pi-roam/v1/testing";
import { LINK_PAGE } from "../app-link.ts";
import { INFO_ROUTE } from "../routes.ts";
import { DESK_INFO_KIND, WIRE_VERSION } from "../wire.ts";

const HOST = "pi.example.com";
const ANDROID =
	"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** Companion test plugin that only adds the HTTPS host name so `phone-desk/server.ts` runs unmodified. */
const HOST_MANIFEST = JSON.stringify({
	name: "test.host",
	version: "0.1.0",
	title: "Test host",
	description: "Admits the test HTTPS host name.",
});
const HOST_SERVER = `import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { Http } from "@earendil-works/pi-roam/v1/server";
const hostPlugin = plugin("test.host");
export default defineFacet((host) => {
	contribute(host, hostPlugin.id("host"), (self) => self.contribute(Http, { hosts: ["${HOST}"] }));
});
`;

let folder: string;
let server: TestServer;

before(async () => {
	folder = await mkdtemp(join(tmpdir(), "phone-desk-link-"));
	const plugin = join(folder, "phone-desk");
	const from = fileURLToPath(new URL("../", import.meta.url));
	await cp(from, plugin, { recursive: true, filter: (path) => !/\/(?:node_modules|test)$/.test(path) });
	const hostPlugin = join(folder, "test-host");
	await mkdir(hostPlugin);
	await writeFile(join(hostPlugin, "plugin.json"), HOST_MANIFEST);
	await writeFile(join(hostPlugin, "server.ts"), HOST_SERVER);
	server = await testServer({ plugins: [plugin, hostPlugin], bases: "installed" }, context);
});

after(async () => {
	await server.close(context);
	await rm(folder, { recursive: true, force: true });
});

/** One request at `path` as a browser with `agent` sends it to `host`; `fetch` cannot name another host. */
function ask(
	path: string,
	agent: string,
	host = HOST,
	body?: string,
): Promise<{ status: number; headers: IncomingHttpHeaders; text: string }> {
	return new Promise((resolve, reject) => {
		const req = httpRequest(
			{
				hostname: "127.0.0.1",
				port: server.port,
				path,
				method: body === undefined ? "GET" : "POST",
				headers: {
					host,
					"user-agent": agent,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
			},
			(res) => {
				let text = "";
				res.setEncoding("utf8").on("data", (part: string) => {
					text += part;
				});
				res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
			},
		);
		req.on("error", reject);
		req.end(body);
	});
}

/** Runs the script of the Android choice page `html` at `url`: its elements by id and the address it leaves. */
function runChoice(html: string, url: string) {
	const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)?.[1];
	assert.ok(script !== undefined);
	const elements = new Map<string, { href: string; textContent: string; hidden: boolean; style: object }>();
	let address = url;
	// Nothing else is there: a script that sends a request ends with an error.
	runInNewContext(script, {
		URLSearchParams,
		addEventListener: () => {},
		location: new URL(url),
		history: {
			replaceState: (_state: null, _title: string, to: string) => {
				address = to;
			},
		},
		document: {
			getElementById: (id: string) => {
				const element = elements.get(id) ?? { href: "", textContent: "", hidden: true, style: {} };
				elements.set(id, element);
				return element;
			},
		},
	});
	return {
		of: (id: string) => elements.get(id) ?? { href: "", textContent: "", hidden: true, style: {} },
		address,
	};
}

/** Runs the upstream sign-in page `html` at `url` and records every `fetch` call it makes. */
async function runSignInPage(html: string, url: string) {
	const script = /<script nonce="[^"]+">([\s\S]*)<\/script>/.exec(html)?.[1];
	assert.ok(script !== undefined);
	const calls: Array<{ url: string; method: string; body: string }> = [];
	const storage = new Map<string, string>();
	const elements = new Map<string, { textContent: string; hidden: boolean }>();
	let address = url;
	let opened = "";
	const loc = new URL(url);
	runInNewContext(script, {
		location: {
			hash: loc.hash,
			pathname: loc.pathname,
			host: loc.host,
			replace: (to: string) => {
				opened = to;
			},
		},
		history: {
			replaceState: (_state: null, _title: string, to: string) => {
				address = to;
			},
		},
		localStorage: {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => {
				storage.set(key, value);
			},
		},
		document: {
			getElementById: (id: string) => {
				const element = elements.get(id) ?? { textContent: "", hidden: true };
				elements.set(id, element);
				return element;
			},
		},
		fetch: async (target: string, init: { method?: string; body?: string }) => {
			calls.push({ url: target, method: init.method ?? "GET", body: init.body ?? "" });
			return { ok: true, status: 200, json: async () => ({ token: "signed-in-token", open: "/" }) };
		},
	});
	await new Promise((resolve) => setImmediate(resolve));
	return { calls, address, opened, storage };
}

describe("phone-desk public info route and Android sign-in link page (real server.ts)", () => {
	it("serves the public versioned phone-desk info route without owner, Pi, or state details", async () => {
		const res = await ask(INFO_ROUTE, "PiRoamPhone/0.3 (Android 16; Test)");
		assert.equal(res.status, 200);
		assert.ok((res.headers["content-type"] ?? "").startsWith("application/json"));
		assert.ok((res.headers["cache-control"] ?? "").includes("no-store"));
		const parsed = JSON.parse(res.text) as Record<string, unknown>;
		assert.deepEqual(parsed, { desk: DESK_INFO_KIND, v: WIRE_VERSION });
		assert.deepEqual(Object.keys(parsed).sort(), ["desk", "v"]);
	});

	it("gives its secret to the package of the app only, has noscript guidance, and stays good until one side uses it", async () => {
		const principal = await owner(server, context);
		const { url } = await server.host.root(
			async (ctx) => (await ctx.get(MySignIns, {})).linkDevice({ origin: `https://${HOST}` }, ctx),
			context,
			{ principal },
		);
		const secret = url.slice(url.indexOf("#") + 1);
		const { status, text: html } = await ask(LINK_PAGE, ANDROID);
		assert.equal(status, 200);

		// With scripting disabled, noscript guidance is present and the missing-link message is not shown statically.
		const staticHtml = html.split("<script")[0]!;
		assert.match(staticHtml, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/i);
		assert.ok(!staticHtml.includes("no longer has it"));
		assert.match(staticHtml, /id=status\b[^>]*\bhidden\b/);

		const page = runChoice(html, url);
		const [data, intent] = page.of("open").href.split("#Intent;");
		assert.equal(data, `intent://${HOST}${LINK_PAGE}`, "the address of the intent has no secret");
		const parts = intent!.split(";");
		assert.equal(parts.pop(), "end");
		const fields = new Map(parts.map((part) => part.split("=", 2) as [string, string]));
		assert.equal(fields.get("package"), "dev.tenant.roam");
		assert.equal(decodeURIComponent(fields.get("S.android.intent.extra.TEXT")!), url);
		assert.equal(decodeURIComponent(fields.get("S.browser_fallback_url")!), url.replace("#", "?noapp#"));
		assert.equal(page.of("browser").href, `${LINK_PAGE}?browser#${secret}`);
		assert.equal(page.address, LINK_PAGE, "the secret left the address");
		assert.ok(!page.of("status").textContent.includes(secret));
		assert.equal(page.of("status").hidden, false);
		assert.equal(page.of("choice").hidden, false);

		// Without the app the browser comes back here: choice is shown again, without promising the link still works.
		const noAppRes = await ask(`${LINK_PAGE}?noapp`, ANDROID);
		const noAppPage = runChoice(noAppRes.text, url.replace("#", "?noapp#"));
		assert.equal(noAppPage.of("choice").hidden, false);
		assert.equal(noAppPage.of("status").hidden, false);
		assert.ok(!noAppPage.of("status").textContent.includes(secret));
		assert.doesNotMatch(noAppPage.of("status").textContent, /still works/i);

		// Reloading without a fragment shows the missing-link status and keeps the choice hidden.
		const missing = runChoice(html, `https://${HOST}${LINK_PAGE}`);
		assert.equal(missing.of("status").hidden, false);
		assert.equal(missing.of("choice").hidden, true);
		assert.ok(missing.of("status").textContent.length > 0);

		const redeemed = await ask(
			LINK_PAGE,
			"PiRoamPhone/0.3 (Android 16; Test)",
			HOST,
			JSON.stringify({ token: secret }),
		);
		assert.equal(redeemed.status, 200, "no page used the link");
	});

	it("redeems in the browser for the browser choice, other systems, and an address without https", async () => {
		const secret = "person.test-secret-value";
		for (const [path, agent, host, origin] of [
			[LINK_PAGE, DESKTOP, HOST, `https://${HOST}`],
			[`${LINK_PAGE}?browser`, ANDROID, HOST, `https://${HOST}`],
			[LINK_PAGE, ANDROID, `127.0.0.1:${server.port}`, `http://127.0.0.1:${server.port}`],
		] as const) {
			const res = await ask(path, agent, host);
			assert.equal(res.status, 200, path);
			const ran = await runSignInPage(res.text, `${origin}${path}#${secret}`);
			assert.equal(ran.calls.length, 1, `${path}: browser page posts the token once`);
			assert.equal(ran.calls[0]!.method, "POST", path);
			assert.equal(ran.calls[0]!.url, LINK_PAGE, path);
			assert.deepEqual(JSON.parse(ran.calls[0]!.body), { token: secret }, path);
			assert.ok(!ran.address.includes(secret), `${path}: secret removed from address`);
			assert.equal(ran.opened, "/", path);
		}
	});
});
