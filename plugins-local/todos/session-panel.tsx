// The panel beside a session: the list of the project in whose folder the session works.

import { ButtonLink, EmptyState, Heading } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, plugin, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { type HeldTodos, nameOf, pathTo } from "./hold.ts";
import { ListView } from "./list-view.tsx";
import { messages } from "./messages.ts";
import { todosPlugin } from "./plugin.ts";
import styles from "./todos.module.css";
import { useProjectOf } from "./use-project-of.ts";
import { WithTodos } from "./with-todos.tsx";

/** The panel, a side entry of a session. */
export const SessionTodosPane = plugin(todosPlugin.name).sidePart<undefined>("panel");

/** The panel of session `session`. */
export function SessionTodos({ session, conversation }: SidePartProps<undefined>) {
	const where = useConversationLocation(session, conversation);
	const { t } = useMessages(messages);
	switch (where.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={where.error} />;
		case "ready": {
			const { chosen } = where;
			return (
				<div className={styles.panel} data-todos-panel="">
					{chosen === null ? (
						<EmptyState.Root>
							<EmptyState.Body>
								<EmptyState.Title level={2}>{t("nowhere")}</EmptyState.Title>
							</EmptyState.Body>
						</EmptyState.Root>
					) : (
						<WithTodos>
							{(held) => <OfFolder {...chosen} held={held} key={`${chosen.machine} ${chosen.folder}`} />}
						</WithTodos>
					)}
				</div>
			);
		}
	}
}

function OfFolder({
	held,
	folder,
	machine,
}: {
	readonly held: HeldTodos;
	readonly folder: string;
	readonly machine: string;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { project, error } = useProjectOf(held, folder, machine);
	if (project === undefined) return <ErrorLine text={error} />;
	return (
		<>
			<header className={styles.bar}>
				<Heading className={styles.grow} level={2} size={5} title={project}>
					{nameOf(project)}
				</Heading>
				<ButtonLink density="compact" hierarchy="tertiary" href={linkHref(pathTo(null))}>
					{t("openPage")}
				</ButtonLink>
			</header>
			<ListView held={held} key={project} project={project} />
		</>
	);
}
