// The setup page shown when Jira is not yet configured, the config file is unreadable, or the server lacks a variable.

import { CopyButton, Heading, SegmentedControl } from "@earendil-works/elanor-react";
import { LockIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { BoardIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import type { Setup } from "./own.ts";
import styles from "./setup-view.module.css";

type Mode = "cloud" | "data-center" | "demo";

const DEMO_JSON = `{
  "jira": { "way": "demo" }
}`;

const CLOUD_JSON = `{
  "jira": {
    "way": "cloud",
    "address": "https://your-site.atlassian.net",
    "email": "you@example.com",
    "key": "$JIRA_TOKEN"
  }
}`;

const DC_JSON = `{
  "jira": {
    "way": "data-center",
    "address": "https://jira.example.com",
    "key": "$JIRA_TOKEN"
  }
}`;

type Unready = Exclude<Setup, { readonly kind: "ready" }>;

/** The screen in place of the board: the steps to connect Jira, or only the missing variable when the file is right. */
export function SetupView({ setup }: { readonly setup: Unready }) {
	const { t } = useMessages(messages);
	return (
		<main className={styles.page} data-jb-page={setup.kind}>
			<div className={styles.frame}>
				{setup.kind === "no-key" ? (
					<div className={styles.startSide}>
						<Intro
							body={t("setupNoKeyBody", setup.site, setup.variable)}
							status={t("setupStatusNoKey")}
							title={t("setupNoKeyTitle", setup.variable)}
							tone="warning"
						/>
					</div>
				) : (
					<Connect kind={setup.kind} />
				)}
			</div>
		</main>
	);
}

/** The steps on the start side and the config file on the end side. */
function Connect({ kind }: { readonly kind: Exclude<Unready["kind"], "no-key"> }) {
	const { t } = useMessages(messages);
	const [mode, setMode] = useState<Mode>("cloud");
	const snippet = mode === "cloud" ? CLOUD_JSON : mode === "data-center" ? DC_JSON : DEMO_JSON;

	const fault = (() => {
		switch (kind) {
			case "missing":
				return {
					status: t("setupStatusMissing"),
					tone: "information" as const,
					title: t("setupMissingTitle"),
					body: t("setupMissingBody"),
					// The demo needs only the file.
					activeStep: mode === "demo" ? 3 : 1,
					badge: t("setupStepNext"),
				};
			case "unreadable":
				return {
					status: t("setupStatusUnreadable"),
					tone: "negative" as const,
					title: t("setupUnreadableTitle"),
					body: t("setupUnreadableBody"),
					activeStep: 3,
					badge: t("setupStepFix"),
				};
		}
	})();

	const steps = [
		{ num: 1, title: t("setupStep1Title"), body: t("setupStep1Body") },
		{ num: 2, title: t("setupStep2Title"), body: t("setupStep2Body") },
		{ num: 3, title: t("setupStep3Title"), body: t("setupStep3Body") },
		{ num: 4, title: t("setupStep4Title"), body: t("setupStep4Body") },
	];

	const modeNote =
		mode === "cloud"
			? t("setupModeNoteCloud")
			: mode === "data-center"
				? t("setupModeNoteDc")
				: t("setupModeNoteDemo");

	return (
		<>
			<div className={styles.startSide}>
				<Intro body={fault.body} status={fault.status} title={fault.title} tone={fault.tone} />

				<ol className={styles.steps}>
					{steps.map((step) => {
						const active = step.num === fault.activeStep;
						return (
							<li
								aria-current={active ? "step" : undefined}
								className={styles.step}
								data-active={active ? "true" : undefined}
								data-step={step.num}
								data-tone={active ? fault.tone : undefined}
								key={step.num}
							>
								<span aria-hidden="true" className={styles.stepNum}>
									{step.num}
								</span>
								<div className={styles.stepCopy}>
									<div className={styles.stepHead}>
										<span className={styles.stepTitle}>{step.title}</span>
										{active ? <span className={styles.stepBadge}>{fault.badge}</span> : null}
									</div>
									<p className={styles.stepBody}>{step.body}</p>
								</div>
							</li>
						);
					})}
				</ol>

				<p className={styles.keyRule}>
					<LockIcon />
					<span>{t("setupKeyNeverInFile")}</span>
				</p>
			</div>

			<section aria-label={t("setupFileHeading")} className={styles.endSide}>
				<div className={styles.fileBar}>
					<span className={styles.fileName}>{t("setupFileHeading")}</span>
					<CopyButton
						aria-label={t("setupCopy")}
						copiedLabel={t("setupCopied")}
						errorLabel={t("setupCopyError")}
						hierarchy="primary"
						value={snippet}
					>
						{t("setupCopy")}
					</CopyButton>
				</div>

				<div className={styles.switchRow}>
					<SegmentedControl.Root<Mode>
						aria-label={t("setupFileHeading")}
						className={styles.modeSwitch}
						density="compact"
						onValueChange={(next) => {
							const chosen = next[0];
							if (chosen !== undefined) setMode(chosen);
						}}
						value={[mode]}
					>
						<SegmentedControl.Item className={styles.modeItem} data-jb-setup-mode="cloud" value="cloud">
							{t("setupModeCloud")}
						</SegmentedControl.Item>
						<SegmentedControl.Item
							className={styles.modeItem}
							data-jb-setup-mode="data-center"
							value="data-center"
						>
							{t("setupModeDc")}
						</SegmentedControl.Item>
						<SegmentedControl.Item className={styles.modeItem} data-jb-setup-mode="demo" value="demo">
							{t("setupModeDemo")}
						</SegmentedControl.Item>
					</SegmentedControl.Root>
				</div>

				<pre className={styles.codeBlock} data-jb-setup-code={mode}>
					<code>{snippet}</code>
				</pre>

				<p className={styles.modeNote}>{modeNote}</p>
			</section>
		</>
	);
}

/** The name of the page, its state, and what is wrong. */
function Intro({
	status,
	tone,
	title,
	body,
}: {
	readonly status: string;
	readonly tone: "information" | "warning" | "negative";
	readonly title: string;
	readonly body: string;
}) {
	const { t } = useMessages(messages);
	return (
		<>
			<div className={styles.eyebrow}>
				<span className={styles.brand}>
					<BoardIcon />
					<span>{t("title")}</span>
				</span>
				<span className={styles.statusTag} data-tone={tone}>
					<span aria-hidden="true" className={styles.statusDot} />
					<span>{status}</span>
				</span>
			</div>

			<div className={styles.intro}>
				<Heading className={styles.heading} level={1} size={3}>
					{title}
				</Heading>
				<p className={styles.lead}>{body}</p>
			</div>
		</>
	);
}
