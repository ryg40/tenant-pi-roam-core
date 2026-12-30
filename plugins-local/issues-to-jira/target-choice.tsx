// The choice of the project and the type of a new ticket, from the projects that are ticked in the Jira board.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { Choice } from "./choice.tsx";
import type { Target } from "./hold.ts";
import type { Project } from "./jira-board.ts";
import { messages } from "./messages.ts";

/** The drop-down. One that names nothing of `projects` shows as "Choose a project and a type". */
export function TargetChoice({
	projects,
	target,
	onPick,
}: {
	readonly projects: readonly Project[];
	readonly target: Target;
	readonly onPick: (target: Target) => void;
}) {
	const { t } = useMessages(messages);
	const all = projects.flatMap(({ key, types }) => types.map(({ name }) => ({ project: key, type: name })));
	const now = all.findIndex(({ project, type }) => project === target.project && type === target.type);
	return (
		<Choice
			data="target"
			items={[
				...(now === -1 ? [{ value: "", label: t("chooseTarget") }] : []),
				...all.map(({ project, type }, at) => ({ value: String(at), label: t("target", project, type) })),
			]}
			label={t("targetLabel")}
			onPick={(at) => {
				const next = all[Number(at)];
				if (at !== "" && next !== undefined) onPick(next);
			}}
			value={now === -1 ? "" : String(now)}
		/>
	);
}

/** `last` when it is still there, else the first project with its story, or its first type. */
export function targetOf(projects: readonly Project[], last: Target): Target {
	const known = projects.find(({ key }) => key === last.project);
	const project = known ?? projects[0];
	if (project === undefined) return { project: "", type: "" };
	const { types } = project;
	const type = types.find(({ name }) => name === last.type) ?? types.find(({ mark }) => mark === "story") ?? types[0];
	return type === undefined ? { project: "", type: "" } : { project: project.key, type: type.name };
}
