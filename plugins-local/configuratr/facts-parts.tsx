// The sections that only show: extensions, accounts, hooks and the kit's modules.

import { Chip } from "@earendil-works/elanor-react";
import { RowHeading, RowList, RowNote, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { HARNESS_NAMES, HARNESSES, HOOK_HARNESSES, NO_EXTENSIONS, SERVICE_NAMES } from "./harnesses.ts";
import { unreadOf } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Modules, Setup } from "./own.ts";
import styles from "./setup-view.module.css";

/** What each harness loads beside skills, on or off. */
export function ExtensionsPart({ setup }: { readonly setup: Setup }) {
	const { t } = useMessages(messages);
	return (
		<>
			<p className={styles.note}>{t("extensionsWhat")}</p>
			{HARNESSES.map((harness) => {
				const rows = setup.extensions.filter((extension) => extension.harness === harness);
				const unread = unreadOf(setup, "settings", harness);
				return (
					<section className={styles.group} key={harness}>
						<RowHeading>{HARNESS_NAMES[harness]}</RowHeading>
						<RowList>
							{rows.map(({ name, on, parts }) => (
								<ValueRow
									data={{ "data-setup-extension": name }}
									description={parts === null ? undefined : parts.join(", ")}
									key={name}
									label={name}
									value={t(on ? "on" : "off")}
								/>
							))}
							{rows.length > 0 ? null : (
								<RowNote>
									{NO_EXTENSIONS.has(harness)
										? t("noExtensions", HARNESS_NAMES[harness])
										: unread === undefined
											? t("none")
											: t("unread", unread.path)}
								</RowNote>
							)}
						</RowList>
					</section>
				);
			})}
		</>
	);
}

/** The accounts of each service by slot, and which one is active. */
export function AccountsPart({ setup }: { readonly setup: Setup }) {
	const { t } = useMessages(messages);
	return (
		<>
			<p className={styles.note}>{t("accountsWhat")}</p>
			{setup.accounts.map(({ service, accounts, failure }) => (
				<section className={styles.group} key={service}>
					<RowHeading>{SERVICE_NAMES[service]}</RowHeading>
					<RowList>
						{accounts.map(({ label, active, login, plan }) => (
							<ValueRow
								data={{ "data-setup-account": label }}
								description={t("loginOf", login, plan)}
								key={label}
								label={label}
								value={
									active ? (
										<Chip.Root density="compact" semantic="positive" variant="soft">
											<Chip.Label>{t("active")}</Chip.Label>
										</Chip.Root>
									) : undefined
								}
							/>
						))}
						{accounts.length === 0 || accounts.some(({ active }) => active) ? null : (
							<RowNote>{t("activeUnknown")}</RowNote>
						)}
						{failure === null ? null : <RowNote>{t("failure", failure.why, failure.detail)}</RowNote>}
					</RowList>
				</section>
			))}
		</>
	);
}

/** The hooks of each harness: when, for what, and which program. */
export function HooksPart({ setup }: { readonly setup: Setup }) {
	const { t } = useMessages(messages);
	return (
		<>
			<p className={styles.note}>{t("hooksWhat")}</p>
			{HOOK_HARNESSES.map((harness) => {
				const rows = setup.hooks.filter((hook) => hook.harness === harness);
				const unread = unreadOf(setup, "hooks", harness);
				return (
					<section className={styles.group} key={harness}>
						<RowHeading>{HARNESS_NAMES[harness]}</RowHeading>
						<RowList>
							{rows.map(({ group, event, matcher, program, on }, at) => (
								<ValueRow
									data={{ "data-setup-hook": event }}
									description={[program ?? t("someProgram"), group, matcher ?? t("eachTime")]
										.filter((words) => words !== "")
										.join(" · ")}
									// biome-ignore lint/suspicious/noArrayIndexKey: two hooks can be equal in every part that shows.
									key={at}
									label={event}
									value={t(on ? "on" : "off")}
								/>
							))}
							{rows.length > 0 ? null : (
								<RowNote>{unread === undefined ? t("none") : t("unread", unread.path)}</RowNote>
							)}
						</RowList>
					</section>
				);
			})}
		</>
	);
}

/** The kit's modules by group, with servr's word for the state of each. */
export function ModulesPart({ modules }: { readonly modules: Modules }) {
	const { t } = useMessages(messages);
	return (
		<>
			{modules.error === null ? null : <p className={styles.alert}>{modules.error}</p>}
			{modules.groups.map(({ title, modules: rows }) => (
				<section className={styles.group} key={title}>
					<RowHeading>{title}</RowHeading>
					<RowList>
						{rows.map(({ name, title: label, state, installed, pinned }) => (
							<ValueRow
								data={{ "data-setup-module": name }}
								description={[installed, pinned === null ? null : t("pinned", pinned)]
									.filter((words) => words !== null)
									.join(" · ")}
								key={name}
								label={label}
								value={state}
							/>
						))}
					</RowList>
				</section>
			))}
		</>
	);
}
