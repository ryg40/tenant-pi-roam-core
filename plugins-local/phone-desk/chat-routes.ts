// The chat routes for the phone: `GET /chats`, `GET /chat` and `POST /act`, with the sign-in checked before and after.

import {
	type Ctx,
	contribute,
	type FacetHost,
	type JsonValue,
	type PiRoamPrincipal,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest, type HttpResponse, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { ChatActs, serveChatActs } from "./chat-acts.ts";
import { createChatSource, serveChatList } from "./chat-source.ts";
import { ACT_BODY_MAX, type BadChatWord, parseAct, parseChatQuery } from "./chat-wire.ts";
import { PhoneChats } from "./chats.ts";
import { SYSTEM_CLOCK } from "./delivery.ts";
import { phoneDeskPlugin } from "./plugin.ts";
import { verifyOwner } from "./routes.ts";
import { Store } from "./store.ts";
import { HOLDS_PER_SIGN_IN, parseHoldSeconds, WIRE_VERSION } from "./wire.ts";

/** The paths under `/x/tenant.phone-desk/v1`. */
export const CHATS_ROUTE = phoneDeskPlugin.route("v1/chats");
export const CHAT_ROUTE = phoneDeskPlugin.route("v1/chat");
export const ACT_ROUTE = phoneDeskPlugin.route("v1/act");

const NO_STORE = { "Cache-Control": "no-store" } as const;
const UNAUTHORIZED: HttpResponse = { kind: "error", status: 401 };
const wrong = (status: 400 | 429, error: BadChatWord["error"]): HttpResponse => ({
	kind: "json",
	status,
	headers: NO_STORE,
	value: { v: WIRE_VERSION, error },
});
// A word holds only JSON values; its readonly fields do not fit the type of a JSON value.
const answer = (word: object): HttpResponse => ({
	kind: "json",
	status: 200,
	headers: NO_STORE,
	value: word as unknown as JsonValue,
});

/** Registers the chat routes, and runs the chats of the phone on `host`. */
export function serveChatRoutes(host: FacetHost<PiRoamPrincipal>): void {
	serveChatActs(host);
	serveChatList(host);
	contribute(host, phoneDeskPlugin.id("chat-http"), (self) => {
		const store = self.get(Store, {});
		const signIns = self.get(SignIns, {});
		const runtime = self.registry(ServerRuntime);
		let live: Ctx<PiRoamPrincipal> | undefined;
		const chats = new PhoneChats({
			store: self.get(ChatActs, {}),
			source: createChatSource(SYSTEM_CLOCK),
			pi: (ctx) => store.pi(ctx),
			runScoped: (signal, fn) => {
				if (live === undefined) throw new Error("phone-desk: a chat opened before activation");
				return runtime.value.host.root(fn, withAbortSignal(signal, live));
			},
		});
		self.onLive(async (ctx) => {
			live = ctx;
			await chats.start(ctx);
		});
		/** Answers with what `work` gives an owner, unless the sign-in ended meanwhile. */
		const forOwner = async (
			request: HttpRequest,
			ctx: Ctx,
			work: (signIn: string) => Promise<HttpResponse>,
		): Promise<HttpResponse> => {
			const signIn = await verifyOwner(request, signIns, ctx);
			if (signIn === undefined) return UNAUTHORIZED;
			const response = await work(signIn);
			if (ctx.abortSignal?.aborted) return UNAUTHORIZED;
			return (await verifyOwner(request, signIns, ctx)) === signIn ? response : UNAUTHORIZED;
		};
		self.contribute(Http, {
			routes: {
				[`GET ${CHATS_ROUTE}`]: (request: HttpRequest, ctx: Ctx) =>
					forOwner(request, ctx, async (signIn) => {
						const hold = parseHoldSeconds(request.query.get("hold"));
						const since = request.query.get("since") ?? "";
						return answer(await chats.list(signIn, since, hold, HOLDS_PER_SIGN_IN, ctx));
					}),
				[`GET ${CHAT_ROUTE}`]: (request: HttpRequest, ctx: Ctx) =>
					forOwner(request, ctx, async (signIn) => {
						const query = parseChatQuery(request.query);
						if (query === undefined) return wrong(400, "bad_chat");
						const hold = parseHoldSeconds(request.query.get("hold"));
						const word = await chats.chat(signIn, query, hold, HOLDS_PER_SIGN_IN, ctx);
						return word === undefined ? wrong(429, "too_many") : answer(word);
					}),
				[`POST ${ACT_ROUTE}`]: (request: HttpRequest, ctx: Ctx) =>
					forOwner(request, ctx, async () => {
						const raw: unknown = await request.json(ACT_BODY_MAX).catch(() => undefined);
						const body = parseAct(raw);
						if (body === undefined) return wrong(400, "bad_act");
						// A slow body can outlast the sign-in: nothing is taken for one that ended.
						const signIn = await verifyOwner(request, signIns, ctx);
						if (signIn === undefined) return UNAUTHORIZED;
						const word = await chats.act(body, signIn, ctx);
						return word === undefined ? wrong(429, "too_many") : answer(word);
					}),
			},
		});
	});
}
