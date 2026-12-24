import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { InMemoryModelsStore } from "@earendil-works/pi-ai";
import * as providers from "@earendil-works/pi-ai/providers/all";
import {
	DEFAULT_RADIUS_GATEWAY,
	getRadiusAllModelsFromConfig,
	getRadiusModelsFromConfig,
} from "@earendil-works/pi-ai/providers/radius-config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthStorage } from "../src/core/auth-storage.ts";
import { ModelRuntime } from "../src/core/model-runtime.ts";
import { RADIUS_PROVIDER_ID } from "../src/core/radius.ts";
import { createAgentSession } from "../src/core/sdk.ts";
import { SessionManager } from "../src/core/session-manager.ts";
import { allowNetwork } from "./test-network-env.ts";

function radiusOAuthCredential(gatewayBaseUrl: string) {
	return {
		type: "oauth" as const,
		access: "access-token",
		refresh: "refresh-token",
		expires: Date.now() + 60 * 60 * 1000,
		gatewayConfig: radiusConfig(gatewayBaseUrl),
	};
}

function radiusConfig(baseUrl: string) {
	return {
		baseUrl,
		models: [
			{
				id: "auto",
				name: "Radius Auto",
				reasoning: false,
				input: ["text" as const],
				cost: { input: 1, output: 2, cacheRead: 0.1, cacheWrite: 0.2 },
				contextWindow: 128000,
				maxTokens: 16384,
			},
		],
	};
}

let tempDir: string;

/** Fork: the build registers no Radius provider, so a test of the unused code adds it. */
function offerRadius(): void {
	vi.spyOn(providers, "builtinProviders").mockReturnValue([providers.radiusProvider()]);
}

beforeEach(() => {
	allowNetwork();
	tempDir = join(tmpdir(), `pi-test-radius-${Date.now()}-${Math.random().toString(36).slice(2)}`);
	mkdirSync(tempDir, { recursive: true });
});

afterEach(() => {
	vi.restoreAllMocks();
	if (tempDir && existsSync(tempDir)) rmSync(tempDir, { recursive: true });
});

describe("Radius provider", () => {
	it("does not restore the catalog of a credential from before the gateway was recorded; the network refresh fetches it", async () => {
		offerRadius();
		// The catalog a pre-ModelsStore credential carries names no gateway, so it is discarded.
		const credentials = AuthStorage.inMemory({
			[RADIUS_PROVIDER_ID]: radiusOAuthCredential("https://radius.example.com/v1"),
		});
		const offline = await ModelRuntime.create({
			credentials,
			modelsStore: new InMemoryModelsStore(),
			modelsPath: null,
			allowModelNetwork: false,
		});

		expect(offline.getModel(RADIUS_PROVIDER_ID, "auto")).toBeUndefined();
		expect(offline.getProvider(RADIUS_PROVIDER_ID)?.name).toBe("Radius");
		expect(offline.hasConfiguredAuth(RADIUS_PROVIDER_ID)).toBe(true);

		vi.spyOn(globalThis, "fetch").mockImplementation(
			async () =>
				new Response(JSON.stringify(radiusConfig("https://radius.example.com/v1")), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		const online = await ModelRuntime.create({
			credentials,
			modelsStore: new InMemoryModelsStore(),
			modelsPath: null,
			allowModelNetwork: true,
		});

		expect(online.getModel(RADIUS_PROVIDER_ID, "auto")).toMatchObject({
			api: "pi-messages",
			baseUrl: "https://radius.example.com/v1",
		});
	});

	it("fetches and stores the catalog for configured Radius auth", async () => {
		offerRadius();
		vi.spyOn(globalThis, "fetch").mockImplementation(
			async () =>
				new Response(JSON.stringify(radiusConfig("https://radius.example.com/v1")), {
					status: 200,
					headers: { "content-type": "application/json" },
				}),
		);
		const modelsStore = new InMemoryModelsStore();
		const credentials = AuthStorage.inMemory({
			[RADIUS_PROVIDER_ID]: {
				type: "oauth",
				access: "access-token",
				refresh: "refresh-token",
				expires: Date.now() + 60 * 60 * 1000,
			},
		});
		const runtime = await ModelRuntime.create({
			credentials,
			modelsStore,
			modelsPath: null,
			allowModelNetwork: true,
		});

		expect(runtime.getModel(RADIUS_PROVIDER_ID, "auto")).toBeDefined();
		expect((await modelsStore.read(RADIUS_PROVIDER_ID))?.models).toHaveLength(1);
		const radiusRequest = vi
			.mocked(fetch)
			.mock.calls.find(([url]) => String(url) === "https://radius.pi.dev/v1/config");
		expect(radiusRequest?.[1]?.headers).toMatchObject({ authorization: "Bearer access-token" });
	});

	it("does not refresh catalogs over the network by default", async () => {
		offerRadius();
		const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected catalog fetch"));
		const modelsStore = new InMemoryModelsStore();
		await modelsStore.write(RADIUS_PROVIDER_ID, {
			models: getRadiusAllModelsFromConfig(RADIUS_PROVIDER_ID, radiusConfig("https://radius.example.com/v1")),
			checkedAt: Date.now(),
			source: DEFAULT_RADIUS_GATEWAY,
		});
		const runtime = await ModelRuntime.create({
			credentials: AuthStorage.inMemory({
				[RADIUS_PROVIDER_ID]: {
					type: "oauth",
					access: "access-token",
					refresh: "refresh-token",
					expires: Date.now() + 60 * 60 * 1000,
					gateway: DEFAULT_RADIUS_GATEWAY,
				},
			}),
			modelsStore,
			modelsPath: null,
		});

		expect(runtime.getModel(RADIUS_PROVIDER_ID, "auto")).toBeDefined();
		expect(fetchSpy).not.toHaveBeenCalled();
	});

	it("does not fetch or make Radius models available without configured auth", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch");
		const runtime = await ModelRuntime.create({
			credentials: AuthStorage.inMemory(),
			modelsStore: new InMemoryModelsStore(),
			modelsPath: null,
			allowModelNetwork: true,
		});

		expect(runtime.getAvailableSnapshot().filter((model) => model.provider === RADIUS_PROVIDER_ID)).toEqual([]);
		expect(fetchSpy.mock.calls.some(([url]) => String(url).includes("radius.pi.dev/v1/config"))).toBe(false);
	});

	it("warns once per switch from membership to PAYG on the same Radius model", async () => {
		const [model] = getRadiusModelsFromConfig(RADIUS_PROVIDER_ID, radiusConfig("https://radius.example.com/v1"));
		const { session } = await createAgentSession({
			cwd: tempDir,
			agentDir: tempDir,
			model,
			sessionManager: SessionManager.inMemory(tempDir),
		});
		try {
			const notify = vi.spyOn(session.extensionRunner.getUIContext(), "notify");
			const respond = session.agent.onResponse!;
			const plan = { status: 200, headers: { "x-radius-credit-pool": "plan" } };
			const payg = { status: 200, headers: { "x-radius-credit-pool": "payg" } };

			await respond(payg, model);
			await respond(plan, model);
			await respond(payg, { ...model, id: "another-model" });
			await respond(payg, model);
			await respond(plan, model);
			await respond(payg, { ...model, provider: "radius-dev" });
			await respond(plan, model);
			await respond({ ...payg, status: 502 }, model);
			expect(notify).not.toHaveBeenCalled();

			await respond(payg, model);
			expect(notify).toHaveBeenCalledExactlyOnceWith(
				"Your Radius membership credits have been used up. This model is now using pay-as-you-go credits.",
				"warning",
			);
			await respond(payg, model);
			expect(notify).toHaveBeenCalledTimes(1);

			await respond(plan, model);
			await respond(payg, model);
			expect(notify).toHaveBeenCalledTimes(2);
		} finally {
			session.dispose();
		}
	});

	it.each(["recommended", "unavailable", "failed", "offline", "saved", "explicit"] as const)(
		"selects the public Radius model at startup: %s",
		async (scenario) => {
			if (scenario === "offline") vi.stubEnv("PI_OFFLINE", "1");
			const config = radiusConfig(`${DEFAULT_RADIUS_GATEWAY}/v1`);
			const bundled = "deepseek-v4.1-flash";
			const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
				if (scenario === "failed") throw new Error("private upstream details");
				return Response.json({
					...config,
					models: [config.models[0], { ...config.models[0], id: bundled }],
					defaultModel: scenario === "unavailable" ? "disabled" : "auto",
				});
			});
			// Unrelated credentials in the developer's environment must not affect startup.
			offerRadius();
			// The build ships no Radius models, so an earlier catalog stands in for them.
			const modelsStore = new InMemoryModelsStore();
			await modelsStore.write("radius", {
				models: getRadiusModelsFromConfig("radius", {
					...config,
					models: [{ ...config.models[0], id: bundled }],
				}),
				checkedAt: Date.now(),
				source: DEFAULT_RADIUS_GATEWAY,
			});
			const modelRuntime = await ModelRuntime.create({
				credentials: AuthStorage.inMemory({ radius: { type: "api_key", key: "test-key" } }),
				modelsStore,
				modelsPath: null,
			});
			const cached = modelRuntime.getModel("radius", bundled)!;
			if (scenario === "saved") {
				writeFileSync(
					join(tempDir, "settings.json"),
					JSON.stringify({ defaultProvider: "radius", defaultModel: bundled }),
				);
			}
			const { session, modelFallbackMessage } = await createAgentSession({
				cwd: tempDir,
				agentDir: tempDir,
				sessionManager: SessionManager.inMemory(tempDir),
				modelRuntime,
				model: scenario === "explicit" ? cached : undefined,
			});
			try {
				expect(session.model).toMatchObject({
					provider: "radius",
					id: scenario === "recommended" ? "auto" : bundled,
				});
				expect(fetch).toHaveBeenCalledTimes(["offline", "saved", "explicit"].includes(scenario) ? 0 : 1);
				expect(modelFallbackMessage).toBe(
					scenario === "failed"
						? `Could not refresh the Radius model catalog. Using radius/${bundled}`
						: undefined,
				);
			} finally {
				session.dispose();
			}
		},
	);

	it("contacts no Radius: a key, a stored sign-in and a gateway of models.json register nothing", async () => {
		vi.stubEnv("RADIUS_API_KEY", "radius-key");
		const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unreachable"));
		const modelsPath = join(tempDir, "models.json");
		writeFileSync(
			modelsPath,
			JSON.stringify({
				providers: {
					radius: { headers: { "x-test": "1" } },
					"radius-dev": { baseUrl: "https://radius.example", oauth: "radius" },
				},
			}),
		);
		const runtime = await ModelRuntime.create({
			credentials: AuthStorage.inMemory({
				[RADIUS_PROVIDER_ID]: radiusOAuthCredential("https://radius.example.com/v1"),
				"radius-dev": radiusOAuthCredential("https://radius.example/v1"),
			}),
			modelsStore: new InMemoryModelsStore(),
			modelsPath,
			allowModelNetwork: true,
		});

		expect(runtime.getError()).toBeUndefined();
		expect(runtime.getProvider(RADIUS_PROVIDER_ID)).toBeUndefined();
		expect(runtime.getProvider("radius-dev")).toBeUndefined();
		expect(fetchSpy.mock.calls.filter(([url]) => String(url).includes("radius"))).toEqual([]);
		// The sign-in stays until a person removes it.
		expect((await runtime.listCredentials()).map((entry) => entry.providerId)).toContain(RADIUS_PROVIDER_ID);
	});
});
