// The sheet that opens the list of another project: one of the projects of this Pi, or a free name.

import { Button, ControlAndLabel, Input } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ErrorLine, SheetFrame, useAction, useMessages, useRolePlaces } from "@earendil-works/pi-roam/v1/web";
import { useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import type { HeldTodos } from "./hold.ts";
import { messages } from "./messages.ts";
import { isProject } from "./own.ts";
import styles from "./todos.module.css";

const ANY_KIND = {} as const;

/** The sheet. `onPick` gets the project of the list to show. */
export function NewListSheet({
	held,
	onPick,
	onClose,
}: {
	readonly held: HeldTodos;
	readonly onPick: (project: string) => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const places = useRolePlaces(PI_WORKSPACE, ANY_KIND);
	const [name, setName] = useState("");
	const typed = name.trim().replace(/(?<=.)\/+$/, "");
	const open = async (project: string) => {
		// A folder in a worktree or below a project has the list of the project.
		const answer = await action.run((ctx) =>
			project.startsWith("/")
				? held.plain.projectOf({ folder: project, machine: null }, ctx)
				: Promise.resolve(project),
		);
		if (answer.kind !== "done") return;
		onPick(answer.value);
		onClose();
	};
	const projects = places.kind === "ready" ? places.rows.filter(({ kind }) => kind === Project.name) : [];
	return (
		<SheetFrame onClose={onClose} title={t("newList")}>
			<div className={styles.sheet} data-tenant-page="" data-todos-sheet="new-list">
				<strong>{t("projects")}</strong>
				{places.kind === "failed" ? <ErrorLine text={places.error} /> : null}
				{places.kind === "ready" && projects.length === 0 ? (
					<p className={styles.quiet}>{t("projectsNone")}</p>
				) : null}
				<ul className={styles.rows} data-tenant-list="">
					{projects.map((project) => (
						<KnownProject
							disabled={action.pending}
							key={project.workspace}
							name={project.name}
							onOpen={open}
							workspace={project.workspace}
						/>
					))}
				</ul>
				<form
					className={styles.bar}
					onSubmit={(event) => {
						event.preventDefault();
						if (isProject(typed)) void open(typed);
					}}
				>
					<div className={styles.grow}>
						<ControlAndLabel description={t("freeNameWhat")} label={t("freeName")}>
							<Input autoComplete="off" data-todos-free-name="" onValueChange={setName} value={name} />
						</ControlAndLabel>
					</div>
					<Button disabled={action.pending || !isProject(typed)} type="submit">
						{t("openList")}
					</Button>
				</form>
				<ErrorLine text={action.error} />
			</div>
		</SheetFrame>
	);
}

/** One project of this Pi, by the folder that its sessions start in; one without a folder goes by its name. */
function KnownProject({
	workspace,
	name,
	disabled,
	onOpen,
}: {
	readonly workspace: WorkspaceId;
	readonly name: string;
	readonly disabled: boolean;
	readonly onOpen: (project: string) => void;
}) {
	const nearest = useNearestDefaults(workspace);
	const location = nearest.kind === "ready" ? nearest.defaults?.location : undefined;
	const project = location?.kind === "folder" ? location.location.folder : name;
	return (
		<li>
			<button
				className={styles.pick}
				data-todos-project={project}
				disabled={disabled || nearest.kind !== "ready" || !isProject(project)}
				onClick={() => onOpen(project)}
				type="button"
			>
				<span>{name}</span>
				{project === name ? null : <span className={styles.quiet}>{project}</span>}
			</button>
		</li>
	);
}
