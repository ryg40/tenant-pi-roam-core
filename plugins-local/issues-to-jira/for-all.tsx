// What a person sets once for the tickets that follow each other: the project, the epic, the sprint, what a new ticket
// ends as, and the comment at the issue.

import { Checkbox } from "@earendil-works/elanor-react";
import { useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { epicFor } from "./check.ts";
import { Choice } from "./choice.tsx";
import { ForAllTickets, type HeldDesk, LastTarget, type Target, useForProject, useReading } from "./hold.ts";
import styles from "./jira.module.css";
import type { FormField, Project } from "./jira-board.ts";
import { messages } from "./messages.ts";

/** The settings. `target` has the project. */
export function ForAllPart({
	held,
	site,
	projects,
	target,
	epicField,
	epicOf,
	isOpen,
	onOpen,
}: {
	readonly held: HeldDesk;
	readonly site: string;
	readonly projects: readonly Project[];
	readonly target: Target;
	/** The field of the type that shows; `null`: the type has none, `undefined`: it is not known now. */
	readonly epicField: FormField | null | undefined;
	/** What the epic of the ticket that shows is kept for; `undefined`: all tickets of the project. */
	readonly epicOf: string | undefined;
	/** Whether all of it shows; else one line says what is set. */
	readonly isOpen: boolean;
	readonly onOpen: (open: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const [{ move, comment }, setForAll] = usePageSlot(ForAllTickets);
	const [, setLast] = usePageSlot(LastTarget);
	const { project } = target;
	const { epic, sprint, setEpic, setSprint } = useForProject(site, project, epicOf);
	const plans = useReading(project === "" ? null : `${site}\n${project}`, (_fresh, ctx) =>
		held.plain.plans({ project }, ctx),
	);
	const { epics = [], sprints = [] } = plans.last?.value ?? {};
	// For a type without an epic the choice stays: it counts for the next ticket, and this one says that it gets none.
	const its = epicField == null ? (epic ?? "") : epicFor(epicField, epic);
	const isFixed = epicField != null && epicFor(epicField, "") !== "";
	// An epic of the settings can be among those that are not in the list.
	const isListed = its === "" || epics.some(({ key }) => key === its);
	const set = [
		project,
		...(its !== ""
			? [epics.find(({ key }) => key === its)?.name ?? its]
			: epicField === undefined
				? []
				: [t("noEpic")]),
		sprint === "" ? t("noSprint") : (sprints.find(({ id }) => id === sprint)?.name ?? sprint),
		move ? t("endDone") : t("endStay"),
		...(comment ? [t("withComment")] : []),
	];
	return (
		<details
			className={styles.forAll}
			data-jira-for-all=""
			onToggle={(event) => onOpen(event.currentTarget.open)}
			open={isOpen}
		>
			<summary>
				<strong className={styles.sheetHeading}>{t("forAll")}</strong>
				{isOpen ? null : `: ${set.join(" · ")}`}
			</summary>
			<div className={styles.settings}>
				<div className={styles.field}>
					<span className={styles.editorLabel}>{t("project")}</span>
					<Choice
						data="project"
						items={projects.map(({ key, name }) => ({ value: key, label: `${name} (${key})` }))}
						label={t("project")}
						onPick={(next) => setLast({ project: next, type: target.type })}
						value={project}
					/>
				</div>
				<div className={styles.field}>
					<span className={styles.editorLabel}>{t("epic")}</span>
					<Choice
						data="epic"
						items={[
							...(isFixed ? [] : [{ value: "", label: t(epicField === undefined ? "unknown" : "noneOf") }]),
							...(isListed ? [] : [{ value: its, label: its }]),
							...epics.map(({ key, name }) => ({ value: key, label: `${name} (${key})` })),
						]}
						label={t("epic")}
						onPick={setEpic}
						value={its}
					/>
					{isFixed ? <p className={styles.quiet}>{t("epicFixed")}</p> : null}
				</div>
				<div className={styles.field}>
					<span className={styles.editorLabel}>{t("sprint")}</span>
					<Choice
						data="sprint"
						items={[
							{ value: "", label: t("noneOf") },
							...(sprint === "" || sprints.some(({ id }) => id === sprint)
								? []
								: [{ value: sprint, label: sprint }]),
							...sprints.map(({ id, name }) => ({ value: id, label: name })),
						]}
						label={t("sprint")}
						onPick={setSprint}
						value={sprint}
					/>
				</div>
				<div className={styles.field}>
					<span className={styles.editorLabel}>{t("endAs")}</span>
					<Choice
						data="end"
						items={[
							{ value: "done", label: t("endDone") },
							{ value: "stay", label: t("endStay") },
						]}
						label={t("endAs")}
						onPick={(next) => setForAll((now) => ({ ...now, move: next === "done" }))}
						value={move ? "done" : "stay"}
					/>
				</div>
				{/* biome-ignore lint/a11y/noLabelWithoutControl: the check box inside it is its control. */}
				<label className={`${styles.check} ${styles.wide}`}>
					<Checkbox.Root
						checked={comment}
						data-jira-comment=""
						onCheckedChange={(on) => setForAll((now) => ({ ...now, comment: on }))}
					>
						<Checkbox.Indicator />
					</Checkbox.Root>
					{t("comment")}
				</label>
				{plans.error === undefined ? null : (
					<p className={`${styles.quiet} ${styles.wide}`}>
						{t("noPlans")} {plans.error}
					</p>
				)}
			</div>
		</details>
	);
}
