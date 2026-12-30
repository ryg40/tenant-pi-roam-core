// The page's address, its hold of the desk, and what it knows of its reader, its connection and Jira's fields.

import { type Context, type EpochMs, str, uuidv7 } from "@earendil-works/pi-roam/v1";
import {
	type Held,
	type Hold,
	homePath,
	PageConnection,
	plugin,
	type RouteShape,
	useAction,
	useErrorText,
	useHeld,
	useMe,
	usePageSlot,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Project } from "./jira-board.ts";
import {
	type Aim,
	type Days,
	Desk,
	type Draft,
	type DraftField,
	type DraftId,
	IssueDesk,
	isRepository,
	type Link,
	WorkDesk,
} from "./own.ts";
import { DocumentDesk } from "./own-documents.ts";
import { jiraPlugin } from "./plugin.ts";
import type { Initiative } from "./travelr.ts";

/** The page. */
export const JiraApp = jiraPlugin.app("issues");

/** What the page shows. `repository: null`: that of the chosen or the open space. */
export type Shown = { readonly part: "issues" | "drafts"; readonly repository: string | null };

/** The page's piece of the address: `[drafts/][<host>/<owner>/<name>]`. */
export const shownRoute: RouteShape<Shown> = {
	parse: (pieces) => {
		const drafts = pieces[0] === "drafts";
		const rest = pieces.slice(drafts ? 1 : 0).join("/");
		// Anyone can write an address.
		if (rest !== "" && !isRepository(rest)) return undefined;
		return { value: { part: drafts ? "drafts" : "issues", repository: rest === "" ? null : rest }, inner: [] };
	},
	format: ({ part, repository }) => [
		...(part === "drafts" ? ["drafts"] : []),
		...(repository === null ? [] : repository.split("/")),
	],
};

/** The address of `shown`. */
export const pathTo = (shown: Shown) => homePath(shownRoute.format(shown), JiraApp);

const slots = plugin(jiraPlugin.name);

/** What the person looks for in the list, and the addresses of the issues that they chose there. */
export type Looking = {
	readonly text: string;
	readonly ticket: "all" | "none" | "has" | "differs";
	readonly state: "finished" | "open" | "both";
	readonly days: Days;
	readonly chosen: readonly string[];
};

/** What the person looks for. At first: what was finished in two weeks and has no ticket. */
export const LookingFor = slots.pageSlot<Looking>("looking", {
	initial: { text: "", ticket: "none", state: "finished", days: 14, chosen: [] },
});

/** What a person sets once for the tickets that follow each other, whatever their project is. */
export type ForAll = {
	/** Whether the ticket of a finished issue goes to "done". */
	readonly move: boolean;
	readonly comment: boolean;
};

/** What a person sets once for all tickets. */
export const ForAllTickets = slots.pageSlot<ForAll>("for-all", { initial: { move: true, comment: false } });

/** What a person sets once for the new tickets of one project. */
export type ForProject = {
	/** The key of the epic, `""` for none; `null`: that of the settings. */
	readonly epic: string | null;
	/** The id of the sprint, `""` for none. */
	readonly sprint: string;
};

const ForProjectAt = slots.pageSlot<ForProject>("for-project", { initial: { epic: null, sprint: "" } });

/** The key of the epic that a person picked for a part of the work of Travelr in one project, `""` for none. */
const EpicOfWork = slots.pageSlot<string>("epic-of-work", {
	initial: "",
	stored: { version: 1, schema: str() },
});

/**
 * What a person set for the new tickets of `project` at `site`, and the ways to change it. `epicOf`: the initiative of
 * Travelr, or the workstream without one, which has an epic of its own: none until the person picks one, which then stays.
 */
export function useForProject(site: string, project: string, epicOf: string | undefined) {
	const [its, setIts] = usePageSlot(ForProjectAt, `${site}\n${project}`);
	const [epic, setEpic] = usePageSlot(EpicOfWork, `${site}\n${project}\n${epicOf ?? ""}`);
	return {
		epic: epicOf === undefined ? its.epic : epic,
		sprint: its.sprint,
		setEpic: (next: string) => (epicOf === undefined ? setIts((now) => ({ ...now, epic: next })) : setEpic(next)),
		setSprint: (next: string) => setIts((now) => ({ ...now, sprint: next })),
	};
}

/** By what the person lists the issues. */
export const ListedBy = slots.pageSlot<"repository" | "work">("listed-by", { initial: "repository" });

/** What a person entered for the ticket of an issue, by the address of the issue: closing the sheet keeps it. */
export type Entering = {
	/** The name of the type; `null`: the proposed one. */
	readonly type: string | null;
	/** A ticket to link, or a new one; `null`: the proposed one, or a new one. */
	readonly choice: TicketChoice | null;
	readonly title: string | null;
	readonly text: string | null;
};

/**
 * `new` counts only as long as the page knows of Jira what it knew then (`over`): a person who saw no ticket did not
 * decide against the one that is found later.
 */
export type TicketChoice =
	| { readonly kind: "link"; readonly key: string }
	| { readonly kind: "new"; readonly over: string };

/** Nothing entered yet. */
export const NOTHING_ENTERED: Entering = { type: null, choice: null, title: null, text: null };

/** What a person entered for the ticket of an issue. */
export const EnteringFor = slots.pageSlot<Entering>("entering", { initial: NOTHING_ENTERED });

/**
 * The fields that a person entered for the ticket of an issue, by the issue, the site, the project and the type: another
 * type has other fields, and the same field has other choices in another project.
 */
export const FieldsFor = slots.pageSlot<readonly DraftField[]>("fields", { initial: [] });

/** What a person entered for an issue of a ticket, by its Jira and its key: closing the dialog keeps it. */
export type EnteringIssue = {
	/** `null` in each: what the dialog proposes. */
	readonly repository: string | null;
	readonly title: string | null;
	readonly text: string | null;
};

/** Nothing entered yet for an issue of a ticket. */
export const NO_ISSUE_ENTERED: EnteringIssue = { repository: null, title: null, text: null };

/** What a person entered for an issue of a ticket. */
export const EnteringIssue = slots.pageSlot<EnteringIssue>("entering-issue", { initial: NO_ISSUE_ENTERED });

/** What a person entered for a document of a ticket, by its Jira, its key and the path of the file: closing keeps it. */
export type EnteringDocument = {
	/** The repository that a new one belongs to, `""` for none; `null`: the proposed one. */
	readonly repository: string | null;
	/** `null` in both: what the form began with. */
	readonly title: string | null;
	readonly text: string | null;
	/** The version of the file that the form showed at the first change, `null` before it and for a new document. */
	readonly version: string | null;
};

/** Nothing entered yet. */
export const NO_DOCUMENT_ENTERED: EnteringDocument = { repository: null, title: null, text: null, version: null };

/** What a person entered for a document of a ticket. */
export const EnteringDocument = slots.pageSlot<EnteringDocument>("entering-document", { initial: NO_DOCUMENT_ENTERED });

/** What stands in a field: texts, and of a choice or a person the names with their ids. */
export type Entered = Pick<DraftField, "values" | "ids">;

/** What is entered into a field of a draft and not saved, by the draft: a redraw keeps it. */
export const Typed = slots.pageSlot<{ readonly field: string; readonly entered: Entered } | null>("typed", {
	initial: null,
});

/** The project and the type that the person chose last, each by its name in Jira; `""`: none yet. */
export type Target = { readonly project: string; readonly type: string };

/** The project and the type that the person chose last. */
export const LastTarget = slots.pageSlot<Target>("target", { initial: { project: "", type: "" } });

/** The page with the settings of the Jira board. */
export const BOARD_SETTINGS = homePath(["settings"], plugin("tenant.jira-board").app("board"));

/** The page with the plugins, which switches the Jira board on. */
export const PLUGINS = homePath([], plugin("pi.chrome").app("plugins"));

/** The desk as a component holds it. */
export type HeldDesk = Held<typeof Desk, typeof SETUP>;

/** The stories of the workstreams as a component holds them. */
export type HeldStories = Held<typeof WorkDesk, typeof STORIES>;

/** The way from a ticket to an issue as a component holds it. */
export type HeldIssueDesk = Held<typeof IssueDesk, typeof TRIES>;

/** The way from a ticket to a document as a component holds it. */
export type HeldDocumentDesk = Held<typeof DocumentDesk, []>;

const TRIES = ["tries"] as const;
const WORK = ["initiatives"] as const;
const STORIES = ["stories", "oldSince"] as const;
const SETUP = ["setup"] as const;
const LINKS = ["links"] as const;
const DRAFTS = ["drafts"] as const;

/** Whether the person is an owner. The server decides who may read; this only keeps others from a refused request. */
export function useOwner(): boolean {
	const me = useMe();
	return me?.kind === "person" && me.owner;
}

/** The desk with its setup for an owner; loading for anyone else. */
export function useDesk(): Hold<typeof Desk, typeof SETUP> {
	return useHeld(Desk, useOwner() ? {} : undefined, SETUP);
}

/** The way from a ticket to an issue, for an owner; loading for anyone else. */
export function useIssueDesk(): Hold<typeof IssueDesk, typeof TRIES> {
	return useHeld(IssueDesk, useOwner() ? {} : undefined, TRIES);
}

/** The way from a ticket to a document, for an owner; loading for anyone else. */
export function useDocumentDesk(): Hold<typeof DocumentDesk, []> {
	return useHeld(DocumentDesk, useOwner() ? {} : undefined, []);
}

/** The initiatives of Travelr, `undefined` while there are none. */
export function useInitiatives(): readonly Initiative[] | undefined {
	const hold = useHeld(WorkDesk, useOwner() ? {} : undefined, WORK);
	return hold.kind === "ready" ? (hold.held.data.initiatives ?? undefined) : undefined;
}

/** Which workstreams have their story, and how old the work of Travelr is; `undefined` until that is here. */
export function useStories(): HeldStories | undefined {
	const hold = useHeld(WorkDesk, useOwner() ? {} : undefined, STORIES);
	return hold.kind === "ready" ? hold.held : undefined;
}

/** The pairs, `undefined` until they are here. A read of its own: only the list needs them. */
export function useLinkRows(): readonly Link[] | undefined {
	const hold = useHeld(Desk, useOwner() ? {} : undefined, LINKS);
	return hold.kind === "ready" ? hold.held.data.links.rows : undefined;
}

/** The drafts, `undefined` until they are here. */
export function useDraftRows(): readonly Draft[] | undefined {
	const hold = useHeld(Desk, useOwner() ? {} : undefined, DRAFTS);
	return hold.kind === "ready" ? hold.held.data.drafts.rows : undefined;
}

/** Whether the page has its connection to Pi: without it, what the page holds is old. */
export function useOnline(): boolean {
	return useRegistry(PageConnection) === "connected";
}

/** An id that the page makes, so a call that is sent twice counts once. */
export const freshId = () => uuidv7() as string as DraftId;

/** What was read, when, for which question, and why the last ask failed; `again` asks for the state of now. */
export type Reading<T> = {
	readonly last: { readonly value: T; readonly at: EpochMs; readonly of: string } | undefined;
	readonly error: string | undefined;
	readonly pending: boolean;
	readonly again: () => void;
};

type Ask<T> = (fresh: boolean, ctx: Context) => Promise<T>;

/**
 * Asks at once, with each other `asked`, and when the connection is back; `null`: nothing. The answer is the one to
 * `asked`: while another question has none yet, there is none, so `asked` names all that the answer depends on.
 */
export function useReading<T>(asked: string | null, ask: Ask<T>): Reading<T> {
	const kept = useKeptReading(asked, ask);
	return kept.last?.of === asked ? kept : { ...kept, last: undefined };
}

/**
 * The same, but the last answer stays while the one to another question is on its way. Only for a list that would else
 * go away under the reader: what is sent must not come from here, unless the value itself says what it is of.
 */
export function useKeptReading<T>(asked: string | null, ask: Ask<T>): Reading<T> {
	const online = useOnline();
	const action = useAction();
	const [round, setRound] = useState(0);
	const [last, setLast] = useState<Reading<T>["last"]>(undefined);
	const [failed, setFailed] = useState<{ readonly error: string; readonly of: string } | undefined>(undefined);
	const askNow = useEffectEvent(() => action.overlap((ctx) => ask(round > 0, ctx)));
	// biome-ignore lint/correctness/useExhaustiveDependencies: each other `asked` and each `round` is a new ask.
	useEffect(() => {
		if (!online || asked === null) return;
		let current = true;
		void askNow().then((result) => {
			if (!current) return;
			if (result.kind === "done") setLast({ value: result.value, at: Date.now() as EpochMs, of: asked });
			setFailed(result.kind === "done" ? undefined : { error: result.error, of: asked });
		});
		return () => {
			current = false;
		};
	}, [asked, round, online]);
	const error = failed?.of === asked ? failed.error : undefined;
	return { last, error, pending: action.pending, again: () => setRound(round + 1) };
}

/**
 * Tells for the savings report that the person got what they opened here, once it `isThere`: one time, however often it is
 * read again while the component stays.
 */
export function useTold(held: HeldDesk, what: "form" | "person" | "search", isThere: boolean): void {
	const { overlap } = useAction(held);
	const isTold = useRef(false);
	useEffect(() => {
		if (!isThere || isTold.current) return;
		isTold.current = true;
		void overlap((ctx) => held.plain.seen({ what }, ctx));
	});
}

/** `value` once it did not change for a moment; an empty one at once. */
export function useSettled(value: string): string {
	const [settled, setSettled] = useState(value);
	useEffect(() => {
		const timer = setTimeout(() => setSettled(value), 300);
		return () => clearTimeout(timer);
	}, [value]);
	return value === "" ? "" : settled;
}

/** The ticked projects; nothing is asked while Jira can't be used. */
export function useProjects(held: HeldDesk): Reading<readonly Project[]> {
	const { jira } = held.data.setup;
	return useReading(jira.kind === "ready" ? `projects ${jira.site}` : null, (_fresh, ctx) => held.plain.projects(ctx));
}

/** What Jira takes for the targets of the open drafts, each for itself: a bad one holds no other back. */
export type Aims = {
	/** `undefined`: not read yet, or it failed. */
	readonly of: (target: Target) => Aim | undefined;
	/** The targets that could not be read. */
	readonly failed: readonly (Target & { readonly error: string })[];
	readonly again: () => void;
	readonly pending: boolean;
};

/** Reads what Jira takes for each of `targets`; nothing while Jira can't be used. */
export function useAims(held: HeldDesk, targets: readonly Target[]): Aims {
	const { jira } = held.data.setup;
	const errorText = useErrorText();
	const site = jira.kind === "ready" ? jira.site : null;
	/** The site belongs to the name: another Jira can have the same project. */
	const nameOf = ({ project, type }: Target) => `${site}\t${project}\t${type}`;
	const names = [...new Set(targets.map(nameOf))].sort();
	const asked = site !== null && names.length > 0 ? names.join("\n") : null;
	const reading = useKeptReading(asked, async (_fresh, ctx) => {
		const read = names.map(async (one) => {
			const [, project = "", type = ""] = one.split("\t");
			const said = await held.plain.aim({ project, type }, ctx).then(
				(aim) => ({ aim, error: undefined }),
				(error: unknown) => ({ aim: undefined, error: errorText(error) }),
			);
			return [one, { project, type, ...said }] as const;
		});
		return new Map(await Promise.all(read));
	});
	const read = asked === null ? undefined : reading.last?.value;
	return {
		of: (target) => read?.get(nameOf(target))?.aim,
		failed: [...(read?.values() ?? [])].flatMap(({ project, type, error }) =>
			error === undefined ? [] : [{ project, type, error }],
		),
		again: reading.again,
		pending: reading.pending,
	};
}
