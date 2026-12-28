// The one question before a terminal or a whole tab ends. It names what runs in each terminal, and only what it named
// ends: when something changed since, the server ends nothing more, and the question comes anew with what changed.

import type { Context } from "@earendil-works/pi-roam/v1";
import { CheckRow, ConfirmSheet, RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import type { HeldStart } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import { type CloseOrder, sameNames, type Tab, type Terminal } from "./own.ts";
import { StateWord } from "./state-word.tsx";

/** The question as it was when it came. */
type Question = {
	readonly kind: "open";
	readonly terminals: readonly Terminal[];
	/** The terminals of the question that this one replaced, and when it did; `null`: the owner asked for it. */
	readonly last: { readonly terminals: readonly Terminal[]; readonly at: number } | null;
	/** The owner's choice to end the terminals with whatever runs in them: a question that replaced another offers it. */
	readonly whatever: boolean;
};

/** How long a question that replaced another one takes no answer. */
const READ_MS = 1_000;

/** The question about `terminals`, as they are now: all those of `tab`, or the one terminal when it is `null`. */
export function CloseSheet({
	held,
	tab,
	terminals,
	note = null,
	onEnded,
	onClose,
}: {
	readonly held: HeldStart;
	/** Its name is the one that the owner saw: only the title has it. */
	readonly tab: Tab | null;
	readonly terminals: readonly Terminal[];
	/** What the owner must know before the answer: that the terminals are not there now. */
	readonly note?: ReactNode;
	/** The owner's answer ended these terminals: also the helpers. */
	readonly onEnded?: (addresses: readonly string[]) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	/** `again`: the terminals are no longer as `before`, so it is asked anew. */
	const [asked, setAsked] = useState<Question | { readonly kind: "again"; readonly before: readonly Terminal[] }>({
		kind: "open",
		terminals,
		last: null,
		whatever: false,
	});
	const question: Question =
		asked.kind === "open"
			? asked
			: { kind: "open", terminals, last: { terminals: asked.before, at: Date.now() }, whatever: false };
	if (question !== asked) setAsked(question);
	const { terminals: named, last, whatever } = question;
	/** Ends what the question named. A throw keeps the question open, with the reason. */
	const close = async (ctx: Context) => {
		// The second click of a double click is no answer to a question that has just come into its place.
		if (last !== null && Date.now() - last.at < READ_MS) throw new Error(t("refusal", "changed", ""));
		const orders = named.map((terminal) => orderFor(terminal, whatever));
		const ended = await (tab === null
			? held.plain.close(orders[0]!, ctx)
			: held.plain.closeTab({ tab: tab.id, terminals: orders }, ctx));
		if (ended.kind === "changed") return onEnded?.(named.flatMap(({ address, helpers }) => [address, ...helpers]));
		if (ended.why === "changed") setAsked({ kind: "again", before: named });
		throw new Error(t("refusal", ended.why, ended.detail));
	};
	const [only] = named;
	const one = tab === null || named.length === 1 ? only : undefined;
	return (
		<ConfirmSheet
			act={t(tab === null ? "close" : "closeTab")}
			data={{ "data-hc-start-confirm": tab?.id ?? only?.address ?? "", "data-tenant-page": "" }}
			onClose={onClose}
			onConfirm={close}
			text={[
				...(last === null ? [] : changesSince(last.terminals, named, t)),
				...(one === undefined
					? [t("closeTabText", named.length)]
					: [t("closeText", t("state", one.state), one.program), ...helpersOf(one, named, t)]),
			].join(" ")}
			title={tab === null ? t("closeTitle", only?.title ?? "", only?.address ?? "") : t("closeTabTitle", tab.name)}
		>
			{note}
			{one !== undefined && last === null ? null : (
				<RowList data={{ "data-tenant-list": "" }}>
					{one !== undefined
						? null
						: named.map((terminal) => (
								<ValueRow
									data={{ "data-hc-start-ends": terminal.address }}
									description={[terminal.program, terminal.address, ...helpersOf(terminal, named, t)].join(
										" · ",
									)}
									key={terminal.address}
									label={terminal.title}
									value={<StateWord state={terminal.state} />}
								/>
							))}
					{last === null ? null : (
						<CheckRow
							checked={whatever}
							data={{ "data-hc-start-whatever": "" }}
							description={t("closeWhateverWhy")}
							label={t(one === undefined ? "closeAllWhatever" : "closeWhatever")}
							onChange={(next) => setAsked({ ...question, whatever: next })}
						/>
					)}
				</RowList>
			)}
		</ConfirmSheet>
	);
}

function orderFor({ address, created, program, state, turn, helpers }: Terminal, whatever: boolean): CloseOrder {
	return whatever
		? { names: "terminal", address, created }
		: { names: "all", address, created, program, state, turn, helpers };
}

/** That helpers end with `terminal`, without those that the question names themselves. */
function helpersOf({ helpers }: Terminal, named: readonly Terminal[], t: Words): string[] {
	const others = helpers.filter((helper) => !named.some(({ address }) => address === helper));
	return others.length === 0 ? [] : [t("closeHelpers", others.length)];
}

/** What a new question says about the one before it, so that the two do not look the same. */
function changesSince(before: readonly Terminal[], now: readonly Terminal[], t: Words): string[] {
	const old = (one: Terminal, all: readonly Terminal[]) =>
		all.find(({ address, created }) => address === one.address && created === one.created);
	const changes = [
		...now.flatMap((one) => {
			const last = old(one, before);
			const said = last === undefined ? [t("sinceNew")] : changesOf(last, one, t);
			return now.length === 1 || said.length === 0 ? said : [`${one.title}: ${said.join(" ")}`];
		}),
		...before.filter((one) => old(one, now) === undefined).map(({ title }) => t("sinceEnded", title)),
	];
	return changes.length === 0 ? [t("sinceBack")] : changes;
}

function changesOf(before: Terminal, now: Terminal, t: Words): string[] {
	return [
		...(before.program === now.program ? [] : [t("sinceProgram", before.program, now.program)]),
		...(before.turn === now.turn ? [] : [t("sinceTurn")]),
		...(before.state === now.state ? [] : [t("sinceState", t("state", before.state))]),
		...(sameNames(before.helpers, now.helpers) ? [] : [t("sinceHelpers")]),
	];
}
