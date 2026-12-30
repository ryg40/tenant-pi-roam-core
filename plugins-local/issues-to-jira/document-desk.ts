// Serves `DocumentDesk`: the documents of a ticket, and the press that writes one, commits it and links it in Jira.

import { BACKGROUND_CONTEXT, type Ctx, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, callerKey, configFile, PublicAddresses, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { linkPage, stepsFor } from "./after.ts";
import { jiraIn } from "./board.ts";
import { JiraFile, settingsOf, trackerFor } from "./config.ts";
import { Places } from "./docsite.ts";
import { answeredDocument, DocumentFailure } from "./document-failure.ts";
import { documentIn } from "./document-text.ts";
import { checkPath, commit, documentsOf, type Operations, readDocument, writeNew, writeOver } from "./documents.ts";
import { answered, refusal } from "./failure.ts";
import { DocumentDesk, type Documents, type SavedDocument } from "./own-documents.ts";
import { barredBy } from "./remotes.ts";
import { Tracker } from "./tracker.ts";

/** How long a call waits for the plugin with the places. Without that plugin each open ticket waits this long. */
const START_MS = 2_000;

/** Serves `DocumentDesk` on `host`. */
export function serveDocumentDesk(host: FacetHost<PiRoamPrincipal>): void {
	let last: Promise<unknown> = Promise.resolve();
	/** Runs the writes one after the other: two presses must not make two documents of a ticket. */
	const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
		const next = last.then(work, work);
		last = next.catch(() => undefined);
		return next;
	};
	host.serve(
		DocumentDesk,
		(_params, principal, _admitted, own) => {
			const file = own.follow(configFile(own, JiraFile).attach);
			const runtime = own.registry(ServerRuntime);
			const publicAddresses = own.registry(PublicAddresses);
			// Who asks is who signed in, never what a page says.
			const caller = callerKey(principal);
			/** Runs `work` as the server, to its end: a page that goes away does not stop it. */
			const root = <T>(work: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
				answeredDocument(answered(runtime.value.host.root(work, BACKGROUND_CONTEXT)));
			const barred = (folder: string) =>
				barredBy(folder, (repository) => new Tracker(trackerFor(settingsOf(file.value), repository), repository));
			/** Commits the document at `path` and then puts its web link at the ticket. */
			const finished = async (
				{ operations, addressOf }: Reached,
				{ site, ticket, origin }: At,
				path: string,
				ctx: Ctx<PiRoamPrincipal>,
			): Promise<SavedDocument> => {
				const { title } = documentIn((await readDocument(operations.folder, path)).whole);
				const name = title ?? path.slice(path.lastIndexOf("/") + 1);
				try {
					await commit(operations.folder, path, `${ticket}: ${name}`);
				} catch (error) {
					if (!(error instanceof DocumentFailure)) throw error;
					return { kind: "uncommitted", path, said: error.detail };
				}
				const [best] = publicAddresses.value;
				const start = best === undefined ? origin : best.kind === "relay" ? best.base : best.origin;
				const page = { title: name, start, address: await addressOf(path) };
				return { kind: "saved", path, link: await linkPage(site, ticket, page, ctx) };
			};
			return {
				of: ({ ticket }) =>
					root(async (ctx): Promise<Documents> => {
						const reached = await reach(caller, ctx);
						if (reached.kind !== "ready") return reached;
						const { operations, addressOf } = reached;
						const { name, noRepository } = operations;
						try {
							const found = await documentsOf(operations, ticket);
							const documents = await Promise.all(
								found.map(async (one) => ({ ...one, address: await addressOf(one.path) })),
							);
							const repositories = operations.repositories.map((one) => ({ ...one }));
							return { kind: "ready", name, repositories, noRepository, documents };
						} catch (error) {
							if (!(error instanceof DocumentFailure) || error.why !== "git") throw error;
							return { kind: "unusable", name, said: error.detail };
						}
					}),
				open: ({ ticket, path }) =>
					root(async (ctx) => {
						const reached = await reach(caller, ctx);
						if (reached.kind !== "ready") throw refusal("changed");
						const { operations } = reached;
						const by = await barred(operations.folder);
						if (path === null) return { barred: by, file: null };
						if (!(await isIts(operations, ticket, path))) throw refusal("changed");
						const { whole, version } = await readDocument(operations.folder, path);
						const { title, text } = documentIn(whole);
						return { barred: by, file: { title, text, version } };
					}),
				save: ({ title, text, to, ...at }) =>
					root((ctx) =>
						inTurn(async (): Promise<SavedDocument> => {
							const reached = await reach(caller, ctx);
							if (reached.kind !== "ready") return { kind: "refused", why: "away" };
							const { operations } = reached;
							const by = await barred(operations.folder);
							if (by !== null) return { kind: "barred", by };
							const written = { title, text };
							const { site, ticket } = at;
							let path: string | undefined;
							if (to.kind === "file") {
								const isWritten =
									(await isIts(operations, ticket, to.path)) &&
									(await writeOver(operations.folder, to.path, to.version, written));
								path = isWritten ? to.path : undefined;
							} else if ((await documentsOf(operations, ticket)).length === 0) {
								const address = site === "" ? "" : `${site}/browse/${ticket}`;
								path = await writeNew(operations, ticket, address, to.repository, written);
							}
							return path === undefined ? { kind: "refused", why: "changed" } : finished(reached, at, path, ctx);
						}),
					),
				finish: ({ path, ...at }) =>
					root((ctx) =>
						inTurn(async (): Promise<SavedDocument> => {
							const reached = await reach(caller, ctx);
							if (reached.kind !== "ready") return { kind: "refused", why: "away" };
							const { operations } = reached;
							const by = await barred(operations.folder);
							if (by !== null) return { kind: "barred", by };
							if (!(await isIts(operations, at.ticket, path))) return { kind: "refused", why: "changed" };
							await checkPath(operations.folder, path);
							return finished(reached, at, path, ctx);
						}),
					),
				move: ({ site, ticket, answers }) =>
					root(async (ctx) => {
						const reached = await reach(caller, ctx);
						const documents = reached.kind === "ready" ? await documentsOf(reached.operations, ticket) : [];
						if (documents.length === 0 || documents.some((one) => one.hasGaps)) throw refusal("changed");
						const only = { move: true, link: false, comment: false, answers };
						const its = { site, ticket, pairs: [] };
						return (await stepsFor(await jiraIn(ctx), site, its, only, async () => {}, ctx)).move;
					}),
			};
		},
		{ admit: admitOwner },
	);
}

type At = { readonly site: string; readonly ticket: string; readonly origin: string };

/** The repository for operations, and the address of the page of a document in it. */
type Reached = { readonly operations: Operations; readonly addressOf: (path: string) => Promise<string> };

/** Asks the plugin with the places for the person `caller`; the other answers say why there are no documents. */
async function reach(
	caller: ReturnType<typeof callerKey>,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<({ readonly kind: "ready" } & Reached) | Exclude<Documents, { readonly kind: "ready" }>> {
	const places = await ctx.get(Places, { callerKey: caller }, { readyTimeout: START_MS }).catch(() => undefined);
	if (places === undefined) return { kind: "off" };
	const { clones, operations: said } = await places.read(ctx);
	if (said.kind === "none")
		return said.why === "not-set" ? { kind: "not-set" } : { kind: "not-listed", named: said.named };
	const { name, folder, noRepository } = said;
	const repositories = clones
		// It holds what was done for the others.
		.filter((clone) => clone.name !== name)
		// That plugin shows no path with a hidden part, so the link in Jira would lead to nothing.
		.filter((clone) => !/(?:^|\/)\./.test(clone.documents))
		.map((clone) => ({ name: clone.name, folder: clone.documents }));
	return {
		kind: "ready",
		operations: { name, folder, repositories, noRepository },
		addressOf: (path) => places.address({ name, path }, ctx),
	};
}

/** Whether the document at `path` is one of `ticket`: a page can send any path. */
const isIts = async (operations: Operations, ticket: string, path: string) =>
	(await documentsOf(operations, ticket)).some((one) => one.path === path);
