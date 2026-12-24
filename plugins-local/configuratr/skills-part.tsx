// The skills of the kit: a row for each, a switch for each harness. A switch asks for a review and turns only when the
// setup was read again after the save.

import { Button, Switch } from "@earendil-works/elanor-react";
import { LockIcon, SearchField, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Target, useChangeSheet } from "./change-sheet.tsx";
import { HARNESS_NAMES, HARNESSES } from "./harnesses.ts";
import { unreadOf } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Harness, Setup, Skill } from "./own.ts";
import styles from "./setup-view.module.css";
import type { SetupHeld } from "./states.tsx";

/** The table. */
export function SkillsPart({ held, setup }: { readonly held: SetupHeld; readonly setup: Setup }) {
	const { t } = useMessages(messages);
	const [looking, setLooking] = useState("");
	const { open, sheet } = useChangeSheet(held, setup);
	const unread = unreadOf(setup, "settings", "pi");
	const words = looking.trim().toLowerCase();
	const shown = setup.skills.filter((skill) =>
		[skill.name, skill.path, skill.description].some((text) => text.toLowerCase().includes(words)),
	);
	return (
		<>
			<SearchField
				autoFocus={false}
				clearLabel={t("clear")}
				onChange={setLooking}
				placeholder={t("searchSkills")}
				value={looking}
			/>
			{unread === undefined ? null : (
				<p className={styles.hint} data-setup-unread="pi">
					{t("skillsUnread", unread.path)}
				</p>
			)}
			<section className={styles.group}>
				<table className={styles.table}>
					<thead>
						<tr>
							<th scope="col">{t("skill")}</th>
							{HARNESSES.map((harness) => (
								<th className={styles.cell} key={harness} scope="col">
									{HARNESS_NAMES[harness]}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{shown.map((skill) => (
							<tr data-setup-skill={skill.path} key={skill.path}>
								<th scope="row">
									<span className={styles.name}>{skill.name}</span>
									<span className={styles.what}>{skill.description}</span>
								</th>
								{HARNESSES.map((harness) => (
									<td className={styles.cell} key={harness}>
										<SkillCell harness={harness} open={open} skill={skill} />
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
				{shown.length === 0 ? <p className={styles.note}>{t("noSkills")}</p> : null}
			</section>
			{setup.skillsOff === null ? null : <p className={styles.note}>{setup.skillsOff}</p>}
			{sheet}
		</>
	);
}

function SkillCell({
	skill,
	harness,
	open,
}: {
	readonly skill: Skill;
	readonly harness: Harness;
	readonly open: (target: Target) => void;
}) {
	const { t } = useMessages(messages);
	const { on, lock } = skill.cells[harness];
	const choose = () => open({ kind: "skill", path: skill.path, harness, on: !on });
	if (lock !== null || on === null)
		return (
			<Button
				aria-label={t("locked", skill.name, HARNESS_NAMES[harness], on)}
				className={styles.locked}
				data-setup-locked={harness}
				hierarchy="tertiary"
				iconStart={<LockIcon />}
				onClick={choose}
			>
				{t(on === null ? "notKnown" : on ? "on" : "off")}
			</Button>
		);
	return (
		<Switch.Root
			aria-label={t("skillFor", skill.name, HARNESS_NAMES[harness])}
			checked={on}
			data-setup-switch={harness}
			onCheckedChange={choose}
		>
			<Switch.Thumb />
		</Switch.Root>
	);
}
