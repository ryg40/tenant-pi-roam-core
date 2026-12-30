// The report as a text to take along: Markdown for a page or a mail, and CSV for a table program.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { savingsMessages } from "./messages-savings.ts";
import {
	CALLS_FROM,
	MODELS,
	type Origin,
	PRICES_FROM,
	SAME,
	SAME_FROM,
	SESSION,
	SIZE,
	TOKENS_FROM,
	WORK,
} from "./prices.ts";
import type { Report } from "./savings.ts";
import type { Compare } from "./savings-own.ts";

/** The words of the report. */
export type SavingsT = Translator<"tenant.jira-board", MessagesOf<typeof savingsMessages>>;

/** One assumption of the calculation, with the places that its numbers come from. */
export type Reason = { readonly title: string; readonly body: string; readonly from: readonly Origin[] };

/** Every assumption, for the page and for the text that is copied. */
export function reasonsOf(t: SavingsT, { model, percent }: Compare): readonly Reason[] {
	const { credits, jira, claude } = SAME;
	const same = { jira, claude, allowance: credits.allowance, credit: credits.price };
	const price = MODELS[model];
	return [
		{ title: t("savingsHowCount"), body: t("savingsHowCountBody"), from: [] },
		{ title: t("savingsHowCalls"), body: t("savingsHowCallsBody"), from: [CALLS_FROM] },
		{ title: t("savingsHowSession"), body: t("savingsHowSessionBody", SESSION), from: [TOKENS_FROM] },
		{ title: t("savingsHowSize"), body: t("savingsHowSizeBody", SIZE.low, SIZE.high), from: [TOKENS_FROM] },
		{
			title: t("savingsHowPrice", price.name),
			body: t("savingsHowPriceBody", price, percent),
			from: [PRICES_FROM],
		},
		{ title: t("savingsHowHere"), body: t("savingsHowHereBody"), from: [] },
		{ title: t("savingsHowSame"), body: t("savingsHowSameBody", same), from: SAME_FROM },
		{ title: t("savingsHowNot"), body: t("savingsHowNotBody"), from: [] },
	];
}

/** Where a number comes from, in words. */
export const originOf = (t: SavingsT, { source, href, read }: Origin) =>
	href === null ? t("savingsOwn", read) : t("savingsFrom", source, read);

/** The words of the numbers of `WORK`, one row for each kind. */
export const workRowsOf = (t: SavingsT) =>
	(Object.keys(WORK) as (keyof typeof WORK)[]).map((kind) => {
		const { calls, written, answer } = WORK[kind];
		return {
			kind,
			calls: t("savingsNumber", calls),
			written: t("savingsNumber", written),
			answer: answer === undefined ? t("savingsMeasured") : t("savingsTokens", answer.low, answer.high),
		};
	});

const lineOf = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

const tableOf = (head: readonly string[], rows: readonly (readonly string[])[]) =>
	[lineOf(head), lineOf(head.map((_, at) => (at === 0 ? "---" : "---:"))), ...rows.map(lineOf)].join("\n");

/** The whole report as Markdown. `said`: its first sentence. */
export function markdownOf(t: SavingsT, said: string, { steps, total }: Report, compare: Compare): string {
	const costs = ({ count, mcp, rest, saved }: Report["total"]) => [
		t("savingsNumber", count),
		...[mcp, rest, saved].map((range) => t("savingsRange", range)),
	];
	return [
		`# ${t("savingsTitle")}`,
		`${said} ${t("savingsIntro")}`,
		tableOf(
			[t("savingsStep"), t("savingsCount"), t("savingsMcp"), t("savingsRest"), t("savingsSaved")],
			[...steps.map((step) => [t("savingsKind", step.kind), ...costs(step)]), [t("savingsTotal"), ...costs(total)]],
		),
		t("savingsNote"),
		`## ${t("savingsHow")}`,
		reasonsOf(t, compare)
			.map(({ title, body, from }) => {
				const origins = from.map((one) =>
					one.href === null ? originOf(t, one) : `[${originOf(t, one)}](${one.href})`,
				);
				return `- **${title}.** ${body}${origins.length === 0 ? "" : ` (${origins.join("; ")})`}`;
			})
			.join("\n"),
		tableOf(
			[t("savingsWork"), t("savingsWorkCalls"), t("savingsWorkWritten"), t("savingsWorkAnswer")],
			workRowsOf(t).map(({ kind, calls, written, answer }) => [t("savingsKind", kind), calls, written, answer]),
		),
	]
		.join("\n\n")
		.concat("\n");
}

/** The table as CSV, with numbers that a program can add up. The mark at the start tells Excel that it is UTF-8. */
export function csvOf(t: SavingsT, { steps, total }: Report): string {
	const head = ["mcp", "rest", "saved"].flatMap((way) => [`${way}_low_usd_estimate`, `${way}_high_usd_estimate`]);
	const costs = ({ count, mcp, rest, saved }: Report["total"]) => [
		String(count),
		...[mcp, rest, saved].flatMap(({ low, high }) => [low.toFixed(6), high.toFixed(6)]),
	];
	const rows = [
		["step", "count", ...head],
		...steps.map((step) => [t("savingsKind", step.kind), ...costs(step)]),
		[t("savingsTotal"), ...costs(total)],
	];
	return `\uFEFF${rows.map((row) => row.join(",")).join("\r\n")}\r\n`;
}
