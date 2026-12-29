// The list of the projects in the one folder, and the form for a new one.

import { Button, ControlAndLabel, Heading, Input } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, useAction, useLinkHref, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useState } from "react";
import { Drafts } from "./drafts.ts";
import { type HeldProjects, makerPath, usePerson, useRepeated } from "./hold.ts";
import { messages, type Texts } from "./messages.ts";
import type { Created } from "./own.ts";
import styles from "./page.module.css";

/** The time between two reads of the list while it shows. */
const LIST_MS = 3_000;

type Refused = Extract<Created, { readonly kind: "refused" }>;

/** The list, the last changed project first. */
export function ProjectList({
	held,
	onOpen,
}: {
	readonly held: HeldProjects;
	readonly onOpen: (name: string) => void;
}) {
	const { t } = useMessages(messages);
	const linkHref = useLinkHref();
	const { value: listed, error } = useRepeated(
		held,
		LIST_MS,
		useCallback((ctx) => held.plain.list({}, ctx), [held]),
	);
	return (
		<div className={styles.list} data-tenant-page="">
			<header className={styles.listHead} data-tenant-head="">
				<Heading level={1} size={3}>
					{t("title")}
				</Heading>
				<p className={styles.quiet}>{t("what")}</p>
			</header>
			<section className={styles.section} data-tenant-card="">
				<Heading data-tenant-section="" level={2} size={5}>
					{t("projects")}
				</Heading>
				{error === undefined ? null : <ErrorLine text={error} />}
				{listed === undefined ? null : listed.unreadable !== undefined ? (
					<ErrorLine text={t("unreadable", listed.folder, listed.unreadable)} />
				) : listed.projects.length === 0 ? (
					<p className={styles.quiet}>{t("empty")}</p>
				) : (
					<RowList data={{ "data-tenant-list": "" }}>
						{listed.projects.map(({ name, title, shots, seconds, fault }) => (
							<ValueRow
								description={fault === undefined ? name : t("brokenRow", fault)}
								href={linkHref(makerPath(name))}
								key={name}
								label={fault === undefined ? title || t("noTitle") : name}
								value={fault === undefined ? t("facts", shots, seconds) : ""}
							/>
						))}
					</RowList>
				)}
				{listed === undefined ? null : <p className={styles.quiet}>{t("inFolder", listed.folder)}</p>}
			</section>
			<NewProject held={held} onOpen={onOpen} />
		</div>
	);
}

function NewProject({ held, onOpen }: { readonly held: HeldProjects; readonly onOpen: (name: string) => void }) {
	const { t } = useMessages(messages);
	const { run, pending, error } = useAction(held);
	const person = usePerson();
	const [name, setName] = useState("");
	const [refused, setRefused] = useState<Refused>();
	const create = async () => {
		setRefused(undefined);
		const made = await run((ctx) => held.plain.create({ name }, ctx));
		if (made.kind !== "done") return;
		if (made.value.kind === "refused") return setRefused(made.value);
		new Drafts(person, made.value.name).forget();
		onOpen(made.value.name);
	};
	return (
		<form
			className={styles.newProject}
			data-tenant-card=""
			onSubmit={(event) => {
				event.preventDefault();
				void create();
			}}
		>
			<Heading data-tenant-section="" level={2} size={5}>
				{t("newProject")}
			</Heading>
			<div className={styles.newRow}>
				<div className={styles.grow}>
					<ControlAndLabel label={t("name")}>
						<Input autoComplete="off" onValueChange={setName} value={name} />
					</ControlAndLabel>
				</div>
				<Button disabled={pending || name.trim() === ""} hierarchy="primary" type="submit">
					{t("create")}
				</Button>
			</div>
			{error === undefined ? null : <ErrorLine text={error} />}
			{refused === undefined ? null : <ErrorLine text={refusalText(t, refused)} />}
		</form>
	);
}

function refusalText(t: Texts, { why, detail }: Refused): string {
	switch (why) {
		case "name":
			return t("refusedName");
		case "exists":
			return t("refusedExists");
		case "io":
			return t("refusedIo", detail);
	}
}
