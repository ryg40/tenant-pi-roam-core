// HTTP routes of the phone desk: public `GET /info`, `GET /desk`, `POST /press`, holds, per-sign-in cap, and sign-in verification before every answer.

import {
	type Ctx,
	contribute,
	type FacetHost,
	type JsonValue,
	type PiRoamPrincipal,
	type Reference,
	type SignInId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import {
	callerKey,
	Http,
	type HttpRequest,
	type HttpResponse,
	OwnerAccess,
	ServerRuntime,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { followHcAgents } from "./agents.ts";
import { type DeskClock, type DeskTimings, PhoneDesk } from "./desk.ts";
import { phoneDeskPlugin } from "./plugin.ts";
import type { Source } from "./source.ts";
import { Store } from "./store.ts";
import {
	type BadPressWord,
	DESK_INFO_KIND,
	type DeskInfoWord,
	type DeskWord,
	HOLDS_PER_SIGN_IN,
	PRESS_BODY_MAX,
	type PressWord,
	parseHoldSeconds,
	parsePress,
	WIRE_VERSION,
} from "./wire.ts";

/** Public capability route under `/x/tenant.phone-desk`, and v1 routes under `/x/tenant.phone-desk/v1`. */
export const INFO_ROUTE = phoneDeskPlugin.route("info");
export const DESK_ROUTE = phoneDeskPlugin.route("v1/desk");
export const PRESS_ROUTE = phoneDeskPlugin.route("v1/press");

const NO_STORE = { "Cache-Control": "no-store" } as const;
const UNAUTHORIZED: HttpResponse = { kind: "error", status: 401 };
const DESK_INFO_BODY: DeskInfoWord = { desk: DESK_INFO_KIND, v: WIRE_VERSION };
const DESK_INFO: HttpResponse = {
	kind: "json",
	status: 200,
	headers: NO_STORE,
	value: DESK_INFO_BODY as unknown as JsonValue,
};
const BAD_PRESS: HttpResponse = {
	kind: "json",
	status: 400,
	headers: NO_STORE,
	value: { v: WIRE_VERSION, error: "bad_press" },
};
const jsonRes = (value: DeskWord | PressWord | BadPressWord): HttpResponse => ({
	kind: "json",
	status: 200,
	headers: NO_STORE,
	value: value as unknown as JsonValue,
});

/** Registers the phone desk HTTP routes and drives the `PhoneDesk` lifecycle on `host`. */
export function serveRoutes(
	host: FacetHost<PiRoamPrincipal>,
	sources: readonly Source[],
	timings?: DeskTimings,
	clock?: DeskClock,
): void {
	contribute(host, phoneDeskPlugin.id("http"), (self) => {
		const store = self.get(Store, {});
		const signIns = self.get(SignIns, {});
		const runtime = self.registry(ServerRuntime);
		let liveCtx: Ctx<PiRoamPrincipal> | undefined;
		const desk = new PhoneDesk({
			store,
			sources,
			followAgents: (onChange, ctx) => followHcAgents(runtime.value.host, onChange, ctx),
			runScoped: (signal, fn) => {
				if (liveCtx === undefined) throw new Error("phone-desk: scope opened before activation");
				return runtime.value.host.root(fn, withAbortSignal(signal, liveCtx));
			},
			timings,
			clock,
		});
		self.onLive(async (ctx) => {
			liveCtx = ctx;
			await desk.start(ctx);
		});
		self.contribute(Http, {
			routes: {
				[`GET ${INFO_ROUTE}`]: {
					public: true,
					handler: async (): Promise<HttpResponse> => DESK_INFO,
				},
				[`GET ${DESK_ROUTE}`]: async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
					const initial = await verifyOwner(request, signIns, ctx);
					if (initial === undefined) return UNAUTHORIZED;
					await desk.waitForChange(
						request.query.get("since") ?? "",
						parseHoldSeconds(request.query.get("hold")),
						initial,
						HOLDS_PER_SIGN_IN,
						ctx,
					);
					if (ctx.abortSignal?.aborted) return UNAUTHORIZED;
					await desk.flushQuestions(ctx);
					if (ctx.abortSignal?.aborted) return UNAUTHORIZED;
					const current = await verifyOwner(request, signIns, ctx);
					return current === undefined ? UNAUTHORIZED : jsonRes(desk.snapshotSync(current));
				},
				[`POST ${PRESS_ROUTE}`]: async (request: HttpRequest, ctx: Ctx): Promise<HttpResponse> => {
					if ((await verifyOwner(request, signIns, ctx)) === undefined) return UNAUTHORIZED;
					let raw: unknown;
					try {
						raw = await request.json(PRESS_BODY_MAX);
					} catch {
						raw = undefined;
					}
					const body = parsePress(raw);
					if (body === undefined)
						return (await verifyOwner(request, signIns, ctx)) === undefined ? UNAUTHORIZED : BAD_PRESS;
					await desk.ready(ctx);
					const acceptedBy = await verifyOwner(request, signIns, ctx);
					if (acceptedBy === undefined) return UNAUTHORIZED;
					const value = await desk.press(body, acceptedBy, ctx);
					return (await verifyOwner(request, signIns, ctx)) === undefined ? UNAUTHORIZED : jsonRes(value);
				},
			},
		});
	});
}

/** Verifies bearer sign-in and live owner access, re-verifying `SignIns.verify` before reading `access.owner.value` synchronously. */
export async function verifyOwner(
	request: HttpRequest,
	signIns: Reference<typeof SignIns>,
	ctx: Ctx,
): Promise<SignInId | undefined> {
	const header = request.headers.get("authorization");
	const token = header === null ? undefined : /^Bearer\s+(\S+)$/i.exec(header)?.[1];
	if (token === undefined) return undefined;
	const principal = await signIns.verify(token, ctx);
	if (principal === null || principal.kind !== "person" || principal.signIn === undefined) return undefined;
	const access = await ctx.get(OwnerAccess, { callerKey: callerKey(principal) });
	try {
		if (!access.owner.value) return undefined;
		const still = await signIns.verify(token, ctx);
		if (still === null || still.kind !== "person" || still.signIn !== principal.signIn) return undefined;
		return access.owner.value ? still.signIn : undefined;
	} finally {
		access.release();
	}
}
