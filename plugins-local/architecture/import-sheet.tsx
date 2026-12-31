// The import: a person chooses a file, sees what it would add and change, and only then takes it.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, SheetFrame, UploadFileIcon, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useRef, useState } from "react";
import { useBase } from "./base.ts";
import type { ImportResult } from "./core/exchange.ts";
import type { Field } from "./core/types.ts";
import styles from "./import-sheet.module.css";
import { messages } from "./messages.ts";
import { type Imported, PART_MAX, PARTS_MAX } from "./own.ts";
import { dateText } from "./value.tsx";

type Step =
	| { readonly kind: "choose" }
	| { readonly kind: "reading" }
	| { readonly kind: "too-long" }
	| { readonly kind: "answer"; readonly file: string; readonly answer: Imported };

/** The sheet of the import. */
export function ImportSheet({ onClose }: { readonly onClose: () => void }) {
	const { database, desk, say } = useBase();
	const { t } = useMessages(messages);
	const input = useRef<HTMLInputElement>(null);
	const action = useAction(desk);
	const [step, setStep] = useState<Step>({ kind: "choose" });

	const read = async (chosen: File) => {
		if (action.pending) return;
		setStep({ kind: "reading" });
		const file = crypto.randomUUID();
		const answer = await action.run(async (ctx) => {
			const text = await chosen.text();
			if (text.length > PART_MAX * PARTS_MAX) return undefined;
			for (let index = 0; index === 0 || index * PART_MAX < text.length; index++)
				await desk.plain.send({ file, index, text: text.slice(index * PART_MAX, (index + 1) * PART_MAX) }, ctx);
			return await desk.plain.preview({ database, file }, ctx);
		});
		if (answer.kind !== "done") setStep({ kind: "choose" });
		else setStep(answer.value === undefined ? { kind: "too-long" } : { kind: "answer", file, answer: answer.value });
	};
	const take = async (file: string, change: number) => {
		const answer = await action.run((ctx) => desk.plain.take({ database, file, change }, ctx));
		if (answer.kind !== "done") return;
		if (answer.value.kind !== "done") return setStep({ kind: "answer", file, answer: answer.value });
		onClose();
		say(t("imported", answer.value.result.source), answer.value.change);
	};

	const preview = step.kind === "answer" && step.answer.kind === "done" ? step.answer : undefined;
	const brings = preview !== undefined && preview.result.added + preview.result.changed > 0;
	return (
		<SheetFrame onClose={onClose} title={t("importTitle")}>
			<div className={styles.sheet} data-tenant-page="">
				{step.kind === "answer" ? <Answer answer={step.answer} /> : <p>{t("importText")}</p>}
				{step.kind === "reading" ? <output>{t("reading")}</output> : null}
				{step.kind === "too-long" ? <ErrorLine text={t("tooLong")} /> : null}
				{action.error === undefined ? null : <ErrorLine text={action.error} />}
				<input
					accept=".json,application/json"
					aria-label={t("choose")}
					hidden
					onChange={(event) => {
						const [chosen] = event.currentTarget.files ?? [];
						if (chosen !== undefined) void read(chosen);
						event.currentTarget.value = "";
					}}
					ref={input}
					type="file"
				/>
				<div className={styles.buttons}>
					<Button
						disabled={action.pending}
						hierarchy={brings ? "tertiary" : "primary"}
						iconStart={<UploadFileIcon />}
						onClick={() => input.current?.click()}
					>
						{t("choose")}
					</Button>
					{preview !== undefined && step.kind === "answer" && brings ? (
						<Button
							hierarchy="primary"
							onClick={() => void take(step.file, preview.change)}
							pending={action.pending}
						>
							{t("doImport")}
						</Button>
					) : null}
				</div>
			</div>
		</SheetFrame>
	);
}

function Answer({ answer }: { readonly answer: Imported }) {
	const { t } = useMessages(messages);
	switch (answer.kind) {
		case "lost":
			return <ErrorLine text={t("lost")} />;
		case "refused":
			return <ErrorLine text={t("refusal", answer.code, answer.detail)} />;
		case "problems":
			return (
				<div role="alert">
					<h3 className={styles.title}>{t("problemsTitle")}</h3>
					<ul className={styles.problems}>
						{answer.problems.map((problem) => (
							<li key={`${problem.record} ${problem.field} ${problem.what}`}>{t("problem", problem)}</li>
						))}
					</ul>
				</div>
			);
		case "unchanged":
			return <output>{t("nothingNew")}</output>;
		case "done":
			return <Preview result={answer.result} />;
	}
}

function Preview({ result }: { readonly result: ImportResult }) {
	const { shape } = useBase();
	const { t } = useMessages(messages);
	const { source, collected, added, changed, same, keptOwn, keptOther, deleted, waiting, options, preview } = result;
	const table = shape.tables.find(({ id }) => id === result.table)?.name ?? "";
	const nameOf = (field: number) => shape.fields.find(({ id }) => id === field)?.name ?? "";
	const shown = ({ type }: Field, text: string) =>
		text === "" ? t("empty") : type === "date" ? dateText(text) : text;
	const notes = [
		...(added + changed === 0 ? [t("nothingNew")] : []),
		...(keptOwn > 0 ? [t("keptOwn", keptOwn)] : []),
		...(keptOther > 0 ? [t("keptOther", keptOther)] : []),
		...(deleted > 0 ? [t("keptDeleted", deleted)] : []),
		...(waiting > 0 ? [t("linksWait", waiting)] : []),
		...options.map(({ field, name }) => t("newOption", nameOf(field), name)),
	];
	return (
		<>
			<p>{t("fromSource", source, table, dateText(collected))}</p>
			<ul className={styles.counts}>
				<li data-kind="add">{t("wouldAdd", added)}</li>
				<li data-kind="change">{t("wouldChange", changed)}</li>
				<li>{t("wouldKeep", same)}</li>
			</ul>
			{notes.map((note) => (
				<p className={styles.note} key={note}>
					{note}
				</p>
			))}
			{preview.length === 0 ? null : (
				<ul aria-label={t("firstLines")} className={styles.lines}>
					{preview.map((line) => {
						const field = line.kind === "change" ? shape.fields.find(({ id }) => id === line.field) : undefined;
						return (
							<li key={`${line.key} ${field?.id ?? ""}`}>
								<strong>{line.name}</strong>
								{line.kind === "add" ? (
									<span className={styles.new}>{t("isNew")}</span>
								) : field === undefined ? null : (
									<span className={styles.step}>
										<span className={styles.field}>{field.name}</span>
										<span>{shown(field, line.before)}</span>
										<span aria-hidden="true">→</span>
										<span>{shown(field, line.after)}</span>
									</span>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</>
	);
}
