// The panel beside a session: the issues of the repository in whose folder the session works.

import { ButtonLink } from "@earendil-works/elanor-react";
import { ErrorLine, NotAvailable, navigate, plugin, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { pathTo } from "./hold.ts";
import styles from "./jira.module.css";
import { JiraState } from "./jira-state.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { jiraPlugin } from "./plugin.ts";
import { Empty } from "./states.tsx";
import { OfFolder } from "./view.tsx";
import { WithDesk } from "./with-desk.tsx";

/** The panel, a side entry of a session. */
export const SessionIssuesPane = plugin(jiraPlugin.name).sidePart<undefined>("panel");

/** The drafts are on the page: a panel is too narrow for them. */
const DRAFTS = pathTo({ part: "drafts", repository: null });

/** The panel of session `session`. */
export function SessionIssues({ session, conversation }: SidePartProps<undefined>) {
	const where = useConversationLocation(session, conversation);
	const linkHref = useLinkHref();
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
				<div className={`${look.look} ${styles.panel}`} data-jira-panel="">
					<ButtonLink density="compact" hierarchy="tertiary" href={linkHref(DRAFTS)}>
						{t("drafts")}
					</ButtonLink>
					{chosen === null ? (
						<Empty title={t("nowhere")} />
					) : (
						<WithDesk>
							{(held) => (
								<>
									<JiraState held={held} />
									<OfFolder
										folder={chosen.folder}
										held={held}
										key={`${chosen.machine} ${chosen.folder}`}
										onDrafts={() => navigate(linkHref(DRAFTS))}
									/>
								</>
							)}
						</WithDesk>
					)}
				</div>
			);
		}
	}
}
