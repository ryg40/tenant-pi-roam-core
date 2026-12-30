// The page "Savings": what the steps in Jira would have cost over MCP, for one time, and how that is calculated.

import { Button, CopyButton, Dropdown, Heading, Input, SegmentedControl } from "@earendil-works/elanor-react";
import { ArrowBackIcon, ErrorLine, NotAvailable, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useId, useRef, useState } from "react";
import { type HeldSavings, useOnline, useSavings } from "./hold.ts";
import look from "./look.module.css";
import { savingsMessages, type When } from "./messages-savings.ts";
import { settingsMessages } from "./messages-settings.ts";
import { MODELS } from "./prices.ts";
import styles from "./savings.module.css";
import { monthsIn, type Period, type Report, reportOf } from "./savings.ts";
import type { Compare, ModelId, MonthRow } from "./savings-own.ts";
import { csvOf, markdownOf, originOf, reasonsOf, workRowsOf } from "./savings-text.ts";
import page from "./settings.module.css";
import { useWrite, type Write } from "./use-write.ts";

/** The page. `onSettings`: the way back. */
export function SavingsView({ onSettings }: { readonly onSettings: () => void }) {
	const { t } = useMessages(savingsMessages);
	const savings = useSavings();
	const titleRef = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		// The link that a person pressed is gone: a reader and the keyboard go on here. A focus beside the page stays.
		if (document.activeElement?.contains(titleRef.current)) titleRef.current?.focus({ preventScroll: true });
	}, []);
	return (
		<main className={`${look.look} ${page.page}`} data-jb-page="savings">
			<div className={page.frame}>
				<header className={page.head}>
					<div className={page.headText}>
						<Heading className={page.title} level={1} ref={titleRef} size={3} tabIndex={-1}>
							{t("savingsTitle")}
						</Heading>
						<p className={page.quiet}>{t("savingsIntro")}</p>
					</div>
					<Button className={page.press} data-jb-savings-back="" hierarchy="secondary" onClick={onSettings}>
						<ArrowBackIcon />
						{t("savingsBack")}
					</Button>
				</header>
				{savings.kind === "loading" ? (
					<p className={page.quiet}>{t("savingsReading")}</p>
				) : savings.kind === "unavailable" ? (
					<NotAvailable />
				) : savings.kind === "failed" ? (
					<ErrorLine text={savings.error} />
				) : (
					<Parts held={savings.held} />
				)}
			</div>
		</main>
	);
}

const PERIODS = { month: "savingsMonth", last: "savingsLast", quarter: "savingsQuarter", all: "savingsAll" } as const;

function Parts({ held }: { readonly held: HeldSavings }) {
	const { t } = useMessages(savingsMessages);
	const [period, setPeriod] = useState<Period>("month");
	const { months, began, compare } = held.data;
	const shown = monthsIn(period, new Date());
	const report = reportOf(months, shown, compare);
	/** The price as the person typed it, until it is saved. */
	const [typed, setTyped] = useState<string>();
	const write = useWrite(held);
	const isTyped = typed !== undefined && typed.trim() !== String(compare.percent);
	/** The report would go out with the price or the model of before. */
	const isWaiting = isTyped || write.pending;
	const { count, mcp, rest } = report.total;
	const said =
		began === null
			? t("savingsNever")
			: count === 0
				? t("savingsNone", whenOf(shown, began, months), began)
				: t("savingsSaid", {
						...{ when: whenOf(shown, began, months), count, there: mcp, here: report.hasAgents ? rest : null },
						model: MODELS[compare.model].name,
					});
	return (
		<div className={styles.body}>
			<section aria-label={t("savingsTitle")} className={page.card}>
				<div className={styles.lead}>
					<SegmentedControl.Root<Period>
						aria-label={t("savingsPeriod")}
						onValueChange={([next]) => {
							if (next !== undefined) setPeriod(next);
						}}
						value={[period]}
					>
						{(Object.keys(PERIODS) as Period[]).map((one) => (
							<SegmentedControl.Item
								className={`${page.press} ${page.name}`}
								data-jb-period={one}
								key={one}
								value={one}
							>
								{t(PERIODS[one])}
							</SegmentedControl.Item>
						))}
					</SegmentedControl.Root>
					<p aria-live="polite" className={styles.said} data-jb-said="">
						{said}
					</p>
				</div>
				{count === 0 ? null : (
					<>
						<StepTable report={report} />
						<div className={`${page.cardFoot} ${styles.bar}`}>
							<div className={styles.notes}>
								<p>{t("savingsNote")}</p>
								<output data-jb-wait="">{isTyped ? t("savingsWait") : ""}</output>
							</div>
							<div className={page.actions}>
								{/* A browser gives a page the clipboard only over https or on the own computer. */}
								{window.isSecureContext ? (
									<CopyButton
										className={page.press}
										copiedLabel={t("savingsCopied")}
										data-jb-copy=""
										disabled={isWaiting}
										errorLabel={t("savingsCopyError")}
										hierarchy="secondary"
										value={() => markdownOf(t, said, report, compare)}
									>
										{t("savingsCopy")}
									</CopyButton>
								) : null}
								<Button
									className={page.press}
									data-jb-csv=""
									disabled={isWaiting}
									hierarchy="secondary"
									onClick={() => saveAs(`jira-savings-${shown?.join("-to-") ?? "all"}.csv`, csvOf(t, report))}
								>
									{t("savingsCsv")}
								</Button>
							</div>
						</div>
					</>
				)}
			</section>
			<CompareWith compare={compare} held={held} setTyped={setTyped} typed={typed} write={write} />
			<How compare={compare} />
		</div>
	);
}

/** The time in words. Old rows go, so `rows` can begin later than the count did. */
function whenOf(months: readonly [string, string] | null, began: string, rows: readonly MonthRow[]): When {
	if (months !== null) return { kind: "months", first: months[0], last: months[1] };
	const first = `${rows[0]?.month ?? ""}-01`;
	return { kind: "since", day: first > began ? first : began };
}

/** Gives the person a file. */
function saveAs(name: string, text: string): void {
	const href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = href;
	link.download = name;
	link.click();
	// The browser has the content once the press is handled.
	setTimeout(() => URL.revokeObjectURL(href));
}

function StepTable({ report: { steps, total } }: { readonly report: Report }) {
	const { t } = useMessages(savingsMessages);
	const cells = ({ count, mcp, rest, saved }: Report["total"]) => (
		<>
			<Cell label={t("savingsCount")}>{t("savingsNumber", count)}</Cell>
			<Cell label={t("savingsMcp")}>{t("savingsRange", mcp)}</Cell>
			<Cell label={t("savingsRest")}>{t("savingsRange", rest)}</Cell>
			<Cell className={styles.saved} label={t("savingsSaved")}>
				{t("savingsRange", saved)}
			</Cell>
		</>
	);
	return (
		<table className={`${page.table} ${styles.numbers}`} data-jb-steps="">
			<caption className={page.unseen}>{t("savingsTable")}</caption>
			<thead>
				<tr>
					<th scope="col">{t("savingsStep")}</th>
					<th scope="col">{t("savingsCount")}</th>
					<th scope="col">{t("savingsMcp")}</th>
					<th scope="col">{t("savingsRest")}</th>
					<th scope="col">{t("savingsSaved")}</th>
				</tr>
			</thead>
			<tbody>
				{steps.map((step) => (
					<tr data-jb-step={step.kind} key={step.kind}>
						<th className={page.fieldName} scope="row">
							{t("savingsKind", step.kind)}
						</th>
						{cells(step)}
					</tr>
				))}
			</tbody>
			<tfoot>
				<tr data-jb-step="all">
					<th scope="row">{t("savingsTotal")}</th>
					{cells(total)}
				</tr>
			</tfoot>
		</table>
	);
}

/** A cell. Where the rows are blocks, the name of its column stands beside it. */
function Cell({
	label,
	className,
	children,
}: {
	readonly label: string;
	readonly className?: string | undefined;
	readonly children: ReactNode;
}) {
	return (
		<td>
			<span aria-hidden="true" className={page.cellLabel}>
				{label}
			</span>
			<span className={className}>{children}</span>
		</td>
	);
}

/** The two choices. Each one is saved at once, for all owners. */
function CompareWith({
	held,
	compare,
	write,
	typed,
	setTyped,
}: {
	readonly held: HeldSavings;
	readonly compare: Compare;
	readonly write: Write;
	readonly typed: string | undefined;
	readonly setTyped: Dispatch<SetStateAction<string | undefined>>;
}) {
	const { t } = useMessages(savingsMessages);
	const { t: ts } = useMessages(settingsMessages);
	const id = useId();
	const isOnline = useOnline();
	const [trouble, setTrouble] = useState<string>();
	const choose = async (next: Compare) => {
		setTrouble(undefined);
		const ended = await write.send((ctx) => held.plain.choose(next, ctx));
		if (ended.kind === "done") return true;
		setTrouble(
			ended.kind === "failed" ? ended.error : ts(ended.kind === "offline" ? "settingsNotSent" : "settingsNotKnown"),
		);
		return false;
	};
	const savePercent = async () => {
		if (typed === undefined) return;
		const percent = Number(typed.trim());
		if (!/^\d+$/.test(typed.trim()) || percent < 1 || percent > 100) return setTrouble(t("savingsPercentWrong"));
		if (percent === compare.percent || (await choose({ ...compare, percent }))) {
			setTrouble(undefined);
			setTyped((now) => (now === typed ? undefined : now));
		}
	};
	return (
		<section aria-labelledby={`${id}-title`} className={page.card}>
			<header className={page.cardHead}>
				<h2 className={page.cardTitle} id={`${id}-title`}>
					{t("savingsCompare")}
				</h2>
			</header>
			<div className={styles.compare}>
				<div className={styles.field}>
					<span className={styles.label} id={`${id}-model`}>
						{t("savingsModel")}
					</span>
					<Dropdown.Root<ModelId>
						disabled={write.pending}
						onValueChange={(model) => {
							if (model !== null && model !== compare.model) void choose({ ...compare, model });
						}}
						value={compare.model}
					>
						<Dropdown.Trigger
							aria-label={`${t("savingsModel")}: ${MODELS[compare.model].name}`}
							className={page.select}
							data-jb-model=""
							density="compact"
						>
							<Dropdown.Value className={page.selectValue}>{MODELS[compare.model].name}</Dropdown.Value>
							<Dropdown.Icon />
						</Dropdown.Trigger>
						<Dropdown.Portal>
							<Dropdown.Positioner align="start" sideOffset={4}>
								<Dropdown.Popup className={`${look.above} ${page.popup}`}>
									<Dropdown.List>
										{(Object.keys(MODELS) as ModelId[]).map((one) => (
											<Dropdown.Item key={one} value={one}>
												<Dropdown.ItemText>{MODELS[one].name}</Dropdown.ItemText>
												<Dropdown.ItemIndicator />
											</Dropdown.Item>
										))}
									</Dropdown.List>
								</Dropdown.Popup>
							</Dropdown.Positioner>
						</Dropdown.Portal>
					</Dropdown.Root>
				</div>
				<div className={styles.field}>
					<label className={styles.label} htmlFor={`${id}-percent`}>
						{t("savingsPercent")}
					</label>
					<Input
						aria-describedby={`${id}-why`}
						className={styles.percent}
						data-jb-percent=""
						id={`${id}-percent`}
						inputMode="numeric"
						onBlur={() => void savePercent()}
						onChange={(event) => setTyped(event.currentTarget.value)}
						onKeyDown={(event) => {
							if (event.key === "Enter") void savePercent();
						}}
						readOnly={write.pending}
						value={typed ?? String(compare.percent)}
					/>
					<span className={page.quiet} id={`${id}-why`}>
						{t("savingsPercentWhy")}
					</span>
				</div>
				{trouble === undefined && isOnline ? null : (
					<p className={page.wrong} data-jb-not-saved="" role="alert">
						{trouble ?? ts("settingsOffline")}
					</p>
				)}
			</div>
		</section>
	);
}

/** Every assumption with its numbers, dates and sources. */
function How({ compare }: { readonly compare: Compare }) {
	const { t } = useMessages(savingsMessages);
	return (
		<section aria-labelledby="jb-savings-how" className={page.card} data-jb-how="">
			<header className={page.cardHead}>
				<h2 className={page.cardTitle} id="jb-savings-how">
					{t("savingsHow")}
				</h2>
			</header>
			<dl className={styles.reasons}>
				{reasonsOf(t, compare).map((reason) => (
					<div key={reason.title}>
						<dt>{reason.title}</dt>
						<dd>
							{reason.body}
							{reason.from.length === 0 ? null : (
								<span className={styles.from}>
									{reason.from.map((origin) =>
										origin.href === null ? (
											<span key={origin.source}>{originOf(t, origin)}</span>
										) : (
											<a href={origin.href} key={origin.source} rel="noreferrer noopener" target="_blank">
												{originOf(t, origin)}
											</a>
										),
									)}
								</span>
							)}
						</dd>
					</div>
				))}
			</dl>
			<table className={`${page.table} ${styles.numbers}`}>
				<thead>
					<tr>
						<th scope="col">{t("savingsWork")}</th>
						<th scope="col">{t("savingsWorkCalls")}</th>
						<th scope="col">{t("savingsWorkWritten")}</th>
						<th scope="col">{t("savingsWorkAnswer")}</th>
					</tr>
				</thead>
				<tbody>
					{workRowsOf(t).map(({ kind, calls, written, answer }) => (
						<tr key={kind}>
							<th className={page.fieldName} scope="row">
								{t("savingsKind", kind)}
							</th>
							<Cell label={t("savingsWorkCalls")}>{calls}</Cell>
							<Cell label={t("savingsWorkWritten")}>{written}</Cell>
							<Cell label={t("savingsWorkAnswer")}>{answer}</Cell>
						</tr>
					))}
				</tbody>
			</table>
		</section>
	);
}
