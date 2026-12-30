// Which Jira is used, or in one sentence what is missing and where to change it, and what the old configuration has.

import { ButtonLink, Notice } from "@earendil-works/elanor-react";
import { useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { BOARD_SETTINGS, type HeldDesk, PLUGINS, useProjects } from "./hold.ts";
import styles from "./jira.module.css";
import { messages } from "./messages.ts";

/** The state of Jira for the whole page. */
export function JiraState({ held }: { readonly held: HeldDesk }) {
	const { t } = useMessages(messages);
	const { jira, broken, unused } = held.data.setup;
	const projects = useProjects(held);
	const missing = () => {
		switch (jira.kind) {
			case "reading":
				return undefined;
			case "off":
				return t("boardOff");
			case "missing":
				return t("boardMissing");
			case "unreadable":
				return t("boardUnreadable");
			case "no-key":
				return t("boardNoKey", jira.variable);
			case "ready":
				return projects.last?.value.length === 0 ? t("boardNoProject") : projects.error;
		}
	};
	const words = missing();
	return (
		<>
			{jira.kind !== "ready" ? null : (
				<p className={styles.site} data-jira-site="">
					{jira.way === "demo" ? t("demo") : jira.site}
				</p>
			)}
			{words === undefined ? null : (
				<Notice.Root data-jira-missing={jira.kind} semantic="information">
					<Notice.Icon />
					<Notice.Title>{words}</Notice.Title>
					<Notice.Actions>
						{/* A plugin that is off has no page. */}
						{jira.kind === "off" ? (
							<Way href={PLUGINS} label={t("plugins")} />
						) : (
							<Way href={BOARD_SETTINGS} label={t("boardSettings")} />
						)}
					</Notice.Actions>
				</Notice.Root>
			)}
			{broken ? (
				<Notice.Root data-jira-broken="" semantic="warning">
					<Notice.Icon />
					<Notice.Title>{t("badSetup")}</Notice.Title>
				</Notice.Root>
			) : null}
			{unused.length === 0 ? null : (
				<Notice.Root data-jira-unused="" semantic="information">
					<Notice.Icon />
					<Notice.Trigger>{t("unused")}</Notice.Trigger>
					<Notice.Detail>
						{unused.map((part) => t(part === "jira" ? "unusedJira" : "unusedTemplates")).join(" ")}{" "}
						{t("unusedEnd")}
					</Notice.Detail>
				</Notice.Root>
			)}
		</>
	);
}

function Way({ href, label }: { readonly href: string; readonly label: string }) {
	const linkHref = useLinkHref();
	return (
		<ButtonLink data-jira-way="" density="compact" hierarchy="secondary" href={linkHref(href)}>
			{label}
		</ButtonLink>
	);
}
