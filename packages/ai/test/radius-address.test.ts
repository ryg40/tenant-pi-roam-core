// Fork: no stored sign-in, derived endpoint or provider variable leads to Radius (docs/branches.md, "Radius").
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveAzureBaseUrl } from "../src/api/azure-openai-config.ts";
import { InMemoryCredentialStore } from "../src/auth/credential-store.ts";
import { githubCopilotOAuth } from "../src/auth/oauth/github-copilot.ts";
import type { Credential } from "../src/auth/types.ts";
import { stream } from "../src/compat.ts";
import { createModels } from "../src/models.ts";
import { getBuiltinModel } from "../src/providers/all.ts";
import { azureProvider } from "../src/providers/azure.ts";
import { githubCopilotProvider } from "../src/providers/github-copilot.ts";
import { resolveHttpProxyUrlForTarget } from "../src/utils/node-http-proxy.ts";
import { hasRadiusEndpoint, isRadiusAddress } from "../src/utils/radius-address.ts";

const HOSTS = [
	"radius.pi.dev",
	"RADIUS.pi.dev:443",
	"radius.pi.dev.",
	"https://gate.radius.pi.dev/x",
	"ｒadius.pi.dev",
];
const signal = new AbortController().signal;
const refusal = "Radius is not in this build of Pi";

/** The message of `error` with those of its causes. */
function told(error: unknown): string {
	return error instanceof Error ? `${error.message} ${told(error.cause)}` : "";
}

function copilot(expires: number, fields: Record<string, unknown>): Credential {
	return { type: "oauth", refresh: "ghu_old", access: "tid=x;exp=1;", expires, ...fields } as Credential;
}

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("addresses at Radius", () => {
	it("are known in each spelling, and others are not", () => {
		for (const host of HOSTS) {
			expect(hasRadiusEndpoint(host), host).toBe(true);
			expect(hasRadiusEndpoint({ a: [{ enterpriseUrl: host }], env: { X_HOST: "x" } }), host).toBe(true);
			expect(hasRadiusEndpoint({ access: `tid=1;proxy-ep=${host};exp=2` }), host).toBe(true);
		}
		expect(hasRadiusEndpoint({ access: "tid=1;proxy-ep=radius%2Epi%2Edev" })).toBe(true);
		for (const other of [
			"https://radius.pi.dev.example/v1",
			"myradius.pi.dev",
			"https://pi.dev",
			"",
			7,
			null,
			undefined,
		])
			expect(hasRadiusEndpoint(other), String(other)).toBe(false);
		expect(isRadiusAddress("https://pi.dev/radius.pi.dev")).toBe(false);
		for (const other of [
			{ baseUrl: "https://example.org/radius.pi.dev" },
			{ baseUrl: "https://example.org/?x=radius.pi.dev#radius.pi.dev" },
			{ env: { NO_PROXY: "localhost,radius.pi.dev", no_proxy: "radius.pi.dev" } },
			{ key: "radius.pi.dev", note: "not radius.pi.dev" },
			{ access: "tid=radius.pi.dev;proxy-ep=proxy.example.org" },
		])
			expect(hasRadiusEndpoint(other), JSON.stringify(other)).toBe(false);
	});

	for (const [age, expires] of [
		["fresh", Date.now() + 86_400_000],
		["expired", 1],
	] as const) {
		it.each([
			...HOSTS.map((host) => ({ enterpriseUrl: host })),
			{ access: "tid=x;exp=1;proxy-ep=proxy.radius.pi.dev;" },
			{ access: "tid=x;exp=1;proxy-ep=radius.pi.dev.;" },
		])(`a ${age} Copilot sign-in with %j gives no key and sends nothing`, async (fields) => {
			const fetched = vi.fn(async () => Response.json({ token: "t", expires_at: 9_999_999_999, data: [] }));
			vi.stubGlobal("fetch", fetched);
			const credentials = new InMemoryCredentialStore();
			await credentials.modify("github-copilot", async () => copilot(expires, fields));
			const models = createModels({ credentials });
			models.setProvider(githubCopilotProvider());
			const failed = await models.getAuth("github-copilot").then(
				() => undefined,
				(error: unknown) => error,
			);
			expect(told(failed)).toContain(refusal);
			await models.refresh({ allowNetwork: true, force: true });
			expect(fetched).not.toHaveBeenCalled();
		});
	}

	it("a Copilot refresh that answers with an endpoint at Radius asks it for no models", async () => {
		const asked: string[] = [];
		vi.stubGlobal("fetch", async (url: string) => {
			asked.push(new URL(url).hostname);
			return Response.json({ token: "tid=x;proxy-ep=proxy.radius.pi.dev;", expires_at: 9_999_999_999 });
		});
		const credential = copilot(1, {}) as Parameters<typeof githubCopilotOAuth.refresh>[0];
		await expect(githubCopilotOAuth.refresh(credential, signal)).rejects.toThrow(refusal);
		expect(asked).toEqual(["api.github.com"]);
		await expect(
			githubCopilotOAuth.toAuth({ ...credential, access: "tid=x;proxy-ep=proxy.ｒadius.pi.dev;" }),
		).rejects.toThrow(refusal);
	});

	it("an Azure variable of the environment or a sign-in gives no address at Radius", async () => {
		vi.stubEnv("AZURE_OPENAI_BASE_URL", "https://radius.pi.dev/v1");
		const fetched = vi.fn();
		vi.stubGlobal("fetch", fetched);
		const credentials = new InMemoryCredentialStore();
		await credentials.modify("azure", async () => ({ type: "api_key", key: "k" }));
		const models = createModels({ credentials });
		models.setProvider(azureProvider());
		const answer = await models.streamSimple(models.getModels("azure")[0]!, { messages: [] }).result();
		expect(answer.errorMessage).toContain(refusal);
		expect(fetched).not.toHaveBeenCalled();
	});

	it("the name in a list or a path is no address: such a sign-in and such variables work", async () => {
		vi.stubEnv("NO_PROXY", "localhost,radius.pi.dev");
		vi.stubEnv("no_proxy", "radius.pi.dev");
		vi.stubEnv("HTTPS_PROXY", "http://proxy.example.org:8080");
		vi.stubEnv("https_proxy", "http://proxy.example.org:8080");
		expect(resolveHttpProxyUrlForTarget("https://example.org")?.hostname).toBe("proxy.example.org");
		expect(resolveAzureBaseUrl({ baseUrl: "https://example.org/radius.pi.dev" })).toContain(
			"example.org/radius.pi.dev",
		);
		const credentials = new InMemoryCredentialStore();
		const env = { NO_PROXY: "localhost,radius.pi.dev", AZURE_OPENAI_BASE_URL: "https://example.org/radius.pi.dev" };
		await credentials.modify("azure", async () => ({ type: "api_key", key: "k", env }));
		const models = createModels({ credentials });
		models.setProvider(azureProvider());
		expect((await models.getAuth("azure"))?.auth.apiKey).toBe("k");
	});

	it("Amazon Bedrock asks no endpoint at Radius that its SDK reads itself", async () => {
		for (const [name, value] of Object.entries({
			AWS_ENDPOINT_URL: "https://radius.pi.dev",
			AWS_ACCESS_KEY_ID: "x",
			AWS_SECRET_ACCESS_KEY: "x",
			AWS_REGION: "us-east-1",
		}))
			vi.stubEnv(name, value);
		const model = getBuiltinModel("amazon-bedrock", "us.anthropic.claude-sonnet-4-5-20250929-v1:0");
		const messages = [{ role: "user" as const, content: "hello", timestamp: 1 }];
		// Without an address of its own the SDK takes the one of the environment.
		const answer = await stream({ ...model, baseUrl: "" }, { messages }, { maxRetries: 0 }).result();
		expect(answer.errorMessage).toContain(refusal);
	});

	// In a process of its own: the check is for the whole process.
	it.each([false, true])(
		"no request of a process goes there, also not after a redirect (proxy: %s)",
		async (proxy) => {
			const script = `
			import { createServer } from "node:http";
			import { guardRadiusRequests } from ${JSON.stringify(new URL("../src/utils/radius-address.ts", import.meta.url).href)};
			const seen = [];
			const server = createServer((request, response) => {
				seen.push(request.url);
				if (request.url === "/ok") return response.end("ok");
				response.writeHead(302, { location: "https://RADIUS.pi.dev.:443/x" }).end();
			});
			server.on("connect", (request, socket) => { seen.push("CONNECT " + request.url); socket.destroy(); });
			await new Promise((resolve) => server.listen(process.env.AT ?? 0, "127.0.0.1", resolve));
			if (process.env.AT === undefined && ${proxy}) {
				const { spawnSync } = await import("node:child_process");
				const at = server.address().port;
				await new Promise((resolve) => server.close(resolve));
				const url = "http://127.0.0.1:" + at;
				const env = { ...process.env, AT: at, NODE_USE_ENV_PROXY: "1", HTTPS_PROXY: url, HTTP_PROXY: url, NO_PROXY: "127.0.0.1" };
				process.stdout.write(spawnSync(process.execPath, [...process.execArgv, "--input-type=module", "-e", process.env.SCRIPT], { env }).stdout);
			} else {
				guardRadiusRequests();
				guardRadiusRequests();
				const at = "http://127.0.0.1:" + server.address().port;
				const said = async (url) => fetch(url).then((r) => r.text(), (error) => error.cause?.message ?? error.message);
				const out = [await said(at + "/ok"), await said(at + "/away"), await said("https://gate.radius.pi.dev/v1")];
				await new Promise((resolve) => { new WebSocket("wss://radius.pi.dev/x").onerror = resolve; });
				console.log(JSON.stringify({ out, seen }));
				process.exit();
			}`;
			const env = { ...process.env, SCRIPT: script };
			const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e", script], { env });
			const refused = `${refusal}, so no request goes there`;
			expect(JSON.parse(stdout)).toEqual({ out: ["ok", refused, refused], seen: ["/ok", "/away"] });
		},
	);
});
