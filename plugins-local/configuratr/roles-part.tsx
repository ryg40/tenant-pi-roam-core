// The role models: what each harness starts with, the model of each role on each harness, and the reviewer slots.

import { Button } from "@earendil-works/elanor-react";
import { RowHeading, RowList, RowNote, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useChangeSheet } from "./change-sheet.tsx";
import { HARNESS_NAMES, HARNESSES } from "./harnesses.ts";
import { unreadOf } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Setup } from "./own.ts";
import styles from "./setup-view.module.css";
import type { SetupHeld } from "./states.tsx";

/** A model with its thinking level. */
type Named = { readonly model: string | null; readonly thinking: string | null };

/** The table. */
export function RolesPart({ held, setup }: { readonly held: SetupHeld; readonly setup: Setup }) {
	const { t } = useMessages(messages);
	const { open, sheet } = useChangeSheet(held, setup);
	const { cells, defaults, filled, path, roles, slots, state } = setup.roles;
	// A role of the file that servr doesn't know shows after its own ones, and can't change.
	const rows = [...new Set([...roles, ...cells.map(({ role }) => role)])];
	return (
		<>
			<section className={styles.group}>
				<RowHeading>{t("roles")}</RowHeading>
				<p className={styles.note}>
					{t("rolesWhat")} {path}
				</p>
				{state === "ok" ? (
					<table className={styles.table}>
						<thead>
							<tr>
								<th scope="col">{t("role")}</th>
								{HARNESSES.map((harness) => (
									<th key={harness} scope="col">
										{HARNESS_NAMES[harness]}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map((role) => (
								<tr data-setup-role={role} key={role}>
									<th scope="row">{role}</th>
									{HARNESSES.map((harness) => {
										const cell = cells.find((each) => each.role === role && each.harness === harness);
										return (
											<td key={harness}>
												{roles.includes(role) ? (
													<Button
														aria-label={`${t("change", t("roleName", role, HARNESS_NAMES[harness]))}: ${wordsOf(cell) ?? t("notSet")}`}
														className={styles.model}
														data-setup-role-cell={harness}
														hierarchy="tertiary"
														onClick={() => open({ kind: "role", role, harness })}
													>
														{wordsOf(cell) ?? "–"}
													</Button>
												) : (
													wordsOf(cell)
												)}
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				) : (
					<p className={styles.note}>{t("fileState", state)}</p>
				)}
			</section>
			{state === "ok" ? (
				<section className={styles.group}>
					<RowHeading>{t("slots")}</RowHeading>
					<RowList>
						<RowNote>{t("slotsWhat")}</RowNote>
						{slots.map((slot) => {
							const now = filled.find((each) => each.slot === slot);
							return (
								<ValueRow
									data={{ "data-setup-slot": slot }}
									key={slot}
									label={t("slot", slot)}
									onChoose={() => open({ kind: "slot", slot })}
									value={now === undefined ? t("notSet") : `${now.harness ?? ""} ${wordsOf(now) ?? ""}`}
								/>
							);
						})}
					</RowList>
				</section>
			) : null}
			{state === "ok" ? (
				<div className={styles.group}>
					<RowList>
						<ValueRow
							data={{ "data-setup-copies": "herdr" }}
							label={t("copies")}
							onChoose={() => open({ kind: "copies", file: "herdr", path })}
						/>
					</RowList>
				</div>
			) : null}
			<section className={styles.group}>
				<RowHeading>{t("defaults")}</RowHeading>
				<RowList>
					{defaults.map((row) => {
						const unread = unreadOf(setup, "settings", row.harness);
						return (
							<ValueRow
								data={{ "data-setup-default": row.harness }}
								description={unread === undefined ? undefined : t("unread", unread.path)}
								key={row.harness}
								label={HARNESS_NAMES[row.harness]}
								value={unread === undefined ? (wordsOf(row) ?? t("notSet")) : t("notKnown")}
							/>
						);
					})}
				</RowList>
			</section>
			{sheet}
		</>
	);
}

function wordsOf(named: Named | undefined): string | null {
	const words = [named?.model, named?.thinking].filter((word) => word !== null && word !== undefined);
	return words.length === 0 ? null : words.join(" · ");
}
