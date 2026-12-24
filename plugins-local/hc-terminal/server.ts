// The server side: the list and the socket's address for owners, and the socket itself, which follows that its person
// is an owner, and that the sign-in that opened it is there, for as long as it is open.

import {
	bool,
	type Ctx,
	checkValue,
	contribute,
	defineFacet,
	type FacetHost,
	forbidden,
	isChordError,
	PersonId,
	type PiRoamPrincipal,
	SignInId,
	until,
} from "@earendil-works/pi-roam/v1";
import {
	abortWhenLost,
	admitOwner,
	Http,
	type HttpRequest,
	type HttpResponse,
	type WebSocketHandle,
} from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { corePath } from "./core-link.ts";
import { safeName } from "./file-name.ts";
import { putFile } from "./file-put.ts";
import { findFile } from "./found-file.ts";
import { listTerminals } from "./list.ts";
import { Address, ATTACH_PATH, attachPath, FILE_MAX, HcTerminals, PUT_PATH, putPath } from "./own.ts";
import { servePage } from "./page-socket.ts";
import { hcTerminalPlugin } from "./plugin.ts";
import { CLOSE_FORBIDDEN, CLOSE_RESTART } from "./socket-protocol.ts";

/** One sign-in of a person, followed: Pi Roam closes the links of an ended sign-in, but not the sockets of a plugin. */
const SocketSignIn = hcTerminalPlugin.local("socket-sign-in", {
	version: 1,
	params: { person: PersonId, signIn: SignInId },
	members: { live: bool() },
});

/** How many sign-ins of a person are looked through, the latest used first: a page that attaches just used its own. */
const SIGN_INS = 1_000;

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	host.serve(
		HcTerminals,
		(_params, _principal, _admitted, self) => {
			const signIns = self.get(SignIns, {});
			/** `path` for the browser that calls. A socket carries no bearer token, and only a sign-in can make its address. */
			const signed = (path: string, ctx: Ctx) => {
				const caller = ctx.principal as PiRoamPrincipal | undefined;
				if (caller?.kind !== "person" || caller.signIn === undefined)
					throw forbidden("hc-terminal: this needs a browser's sign-in");
				return signIns.urlToken({ signIn: caller.signIn, path }, ctx);
			};
			return {
				list: () => listTerminals(corePath()),
				attach: ({ address }, ctx) => signed(attachPath(address), ctx),
				file: async ({ address, names }) => (await findFile(corePath(), address, names)) ?? null,
				place: ({ address, name }, ctx) => signed(putPath(address, safeName(name)), ctx),
			};
		},
		{ admit: admitOwner },
	);
	host.serve(SocketSignIn, ({ person, signIn }, self) => {
		const rows = self.liveQuery(self.get(SignIns, {}).rows.ofPersonByLastUse, { person }, { first: SIGN_INS });
		return { live: self.derive([rows], ([{ rows }]) => rows.some((row) => row.signIn === signIn)) };
	});
	contribute(host, hcTerminalPlugin.id("attach"), (self) => {
		self.contribute(Http, {
			sockets: { [`${ATTACH_PATH}/:terminal`]: attach, [`${ATTACH_PATH}/:machine/:terminal`]: attach },
			routes: {
				[`PUT ${PUT_PATH}/:terminal/:name`]: { handler: keep },
				[`PUT ${PUT_PATH}/:machine/:terminal/:name`]: { handler: keep },
			},
		});
	});
});

/** hc's address of the terminal that `request` names, if it is one. */
function addressOf({ params: { machine, terminal } }: HttpRequest): string | undefined {
	const address = machine === undefined ? terminal : `${machine}/${terminal}`;
	return checkValue(Address, address) === undefined ? address : undefined;
}

/** The person's own hold of the owners' object: who is no owner gets none, and it ends when they are none any more. */
function heldByOwner(ctx: Ctx) {
	return ctx.get(HcTerminals, {}).catch((error: unknown) => {
		if (isChordError(error) && error.code === "forbidden") return undefined;
		throw error;
	});
}

/** Hands the file in the body of `request` to hc, for the program of the terminal: 403 for who is no owner. */
async function keep(request: HttpRequest, ctx: Ctx): Promise<HttpResponse> {
	const held = await heldByOwner(ctx);
	if (held === undefined) return { kind: "error", status: 403 };
	held.release();
	const address = addressOf(request);
	const name = request.params.name ?? "";
	if (address === undefined || safeName(name) !== name) return { kind: "error", status: 404 };
	const chunks: Uint8Array[] = [];
	for await (const chunk of request.body(FILE_MAX)) chunks.push(chunk);
	return { kind: "json", value: await putFile(corePath(), address, name, Buffer.concat(chunks)) };
}

/** Attaches `socket` to the terminal that `request` names, while its person is an owner and its sign-in is there. */
async function attach(socket: WebSocketHandle, request: HttpRequest, ctx: Ctx): Promise<void> {
	const address = addressOf(request);
	// The server authenticated it: a principal of Pi Roam (Chord types the one of a socket as any app's).
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	const { person, signIn } = principal?.kind === "person" ? principal : {};
	const held = address !== undefined && signIn !== undefined ? await heldByOwner(ctx) : undefined;
	if (address === undefined || held === undefined || person === undefined || signIn === undefined) {
		socket.close(CLOSE_FORBIDDEN, "forbidden");
		return;
	}
	const opener = await ctx.get(SocketSignIn, { person, signIn });
	const lost = new AbortController();
	abortWhenLost(held, "attach", lost, ctx);
	until(opener.live, (live) => !live, ctx).then(
		() => lost.abort(),
		// The sign-ins can't be followed now: the page attaches again, and is judged anew. The end of `ctx` is the socket's.
		() => {
			if (ctx.abortSignal?.aborted !== true) socket.close(CLOSE_RESTART, "restart");
		},
	);
	lost.signal.addEventListener("abort", () => socket.close(CLOSE_FORBIDDEN, "forbidden"), { once: true });
	socket.once("close", () => {
		held.release();
		opener.release();
		lost.abort();
	});
	if (socket.readyState === socket.OPEN && !lost.signal.aborted) servePage(socket, corePath(), address, ctx);
}
