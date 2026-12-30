// Which issues go into the story of a workstream, and which stay out and why. It stands above the press that makes it.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { StoryOf } from "./issue-rows.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";

/** The issues of `story`. */
export function StoryNotes({ story: { issues, out } }: { readonly story: StoryOf }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.tell} data-jira-story={issues.length}>
			<strong className={styles.sheetHeading}>{t("storyIssues", issues.length)}</strong>
			{issues.length === 0 ? null : (
				<ul className={styles.storyIssues}>
					{issues.map(({ issue: { url, number, title } }) => (
						<li key={url}>
							#{number} {title}
						</li>
					))}
				</ul>
			)}
			{out.length === 0 ? null : (
				<>
					<strong className={styles.sheetHeading}>{t("storyOut")}</strong>
					<ul className={styles.storyIssues}>
						{out.map(({ row: { issue }, why, ticket }) => (
							<li data-jira-out={why} key={issue.url}>
								#{issue.number} {issue.title}: {t("outWhy", why, ticket)}
							</li>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
