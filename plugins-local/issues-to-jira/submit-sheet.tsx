// The last look before a draft goes out: the site, the project, the type and the exact fields. The press here is the one
// thing that makes its ticket.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { isDescription, losesText, problemsOf, shownFields, unseenFields, valuesOf } from "./check.ts";
import { Frame } from "./frame.tsx";
import { type HeldDesk, useOnline } from "./hold.ts";
import { partsOf } from "./issue-text.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";
import type { Aim, Draft, Lacks } from "./own.ts";

/** A line that is only a hint of the text of a type: the Jira board leaves it out. */
const HINT = /^\s*(?:[-*] )?\[[^\]]*\]\s*$/m;

/** The sheet for `draft`. */
export function SubmitSheet({
	held,
	draft,
	aim,
	site,
	onClose,
	onThere,
}: {
	readonly held: HeldDesk;
	readonly draft: Draft;
	/** `undefined`: it is not read yet. */
	readonly aim: Aim | undefined;
	readonly site: string;
	readonly onClose: () => void;
	/** The answer came: what the ticket lacks, nothing when there is none. */
	readonly onThere: (lacks: Lacks) => void;
}) {
	const { t } = useMessages(messages);
	const online = useOnline();
	const action = useAction(held);
	const [sent, setSent] = useState(false);
	const { id, version, project, type, sprint, fields, work } = draft;
	const problems = problemsOf(fields, aim);
	const isShort = losesText(fields, aim);
	const rows = [
		...shownFields(fields, aim).filter(({ field }) => !(isShort && field.toLowerCase() === "description")),
		...unseenFields(fields, aim).map(({ id, name, value }) => ({ field: id, label: name, ...valuesOf(value) })),
	].filter(({ values }) => values.length > 0);
	const submit = async () => {
		setSent(true);
		const result = await action.run((ctx) => held.plain.submit({ site, id, version }, ctx));
		setSent(false);
		if (result.kind !== "done") return;
		onThere(result.value);
		onClose();
	};
	return (
		<Frame data="submit" onClose={onClose} title={t("submitTitle")}>
			<div className={styles.sheet} data-jira-submit-sheet="">
				<p className={styles.siteBox}>
					{t("submitTo")}: <strong data-jira-submit-site="">{site === "" ? t("demo") : site}</strong>
				</p>
				<section className={styles.target} data-jira-submit-draft={id}>
					<strong className={styles.sheetHeading}>{t("target", project, type)}</strong>
					<table className={styles.table}>
						<thead className={styles.hidden}>
							<tr>
								<th scope="col">{t("field")}</th>
								<th scope="col">{t("value")}</th>
							</tr>
						</thead>
						<tbody>
							{rows.map(({ field, label, values }) => (
								<tr key={field}>
									<th scope="row">{label}</th>
									<td>{values.join(", ")}</td>
								</tr>
							))}
						</tbody>
					</table>
					{sprint === "" ? null : <p className={styles.quiet}>{t("withSprint")}</p>}
					{isShort ? <p className={styles.quiet}>{t("noText", type)}</p> : null}
					{HINT.test(partsOf(fields.find(isDescription)?.values[0] ?? "").text) ? (
						<p className={styles.quiet}>{t("hints")}</p>
					) : null}
					{problems.map(({ field, name, why, detail }) => (
						<p className={styles.problem} key={`${field} ${why}`}>
							{t("problem", why, detail, name)}
						</p>
					))}
					{aim === undefined ? <p className={styles.quiet}>{t("reading")}</p> : null}
				</section>
				<p className={styles.quiet}>
					{work === undefined
						? t("submitWhat")
						: t(
								"submitStory",
								work.issues.map(({ number }) => `#${number}`),
							)}
				</p>
				{sent ? <output className={styles.waitLine}>{t("submitting")}</output> : null}
				<div className={styles.sheetActs}>
					<Button
						data-jira-submit-now=""
						disabled={!online || action.pending || aim === undefined || problems.length > 0}
						onClick={() => void submit()}
					>
						{t("submitNow")}
					</Button>
					<Button hierarchy="tertiary" onClick={onClose}>
						{sent ? t("close") : t("cancel")}
					</Button>
				</div>
				<ErrorLine text={action.error} />
			</div>
		</Frame>
	);
}
