// The switches of the notices of this device, off until the owner turns one on.

import { Heading } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	RowList,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { obstacle, subscribed, subscription } from "./device.ts";
import { messages } from "./messages.ts";
import { Notices, type Wants, wantsAny } from "./own.ts";
import styles from "./tasks.module.css";

/** The switches, or why this device can have no notices. */
export function NoticeSwitches() {
	const notices = useHeld(Notices, {}, []);
	const { t } = useMessages(messages);
	const why = obstacle();
	return (
		<section className={styles.notices} data-owner-tasks-notices={why ?? ""} data-tenant-card="">
			<Heading data-tenant-section="" level={2} size={5}>
				{t("notices")}
			</Heading>
			<div className={styles.notices}>
				<p className={styles.quiet}>{t(why ?? "noticeWhat")}</p>
				{why === undefined && notices.kind === "ready" ? <Switches held={notices.held} /> : null}
				{notices.kind === "failed" ? <ErrorLine text={notices.error} /> : null}
			</div>
		</section>
	);
}

const NOTHING: Wants = { tasks: false, blocked: false, done: "off" };

/** What the server keeps for this device, and the key that the device subscribes with. */
type Known = { readonly wants: Wants; readonly publicKey: string };

function Switches({ held }: { readonly held: Held<typeof Notices> }) {
	const action = useAction(held);
	const [known, setKnown] = useState<Known>();
	// The browser's refusal, or its missing answer: no error of Pi.
	const [refused, setRefused] = useState(false);
	const { t } = useMessages(messages);
	const read = useEffectEvent(() =>
		action.run(async (ctx) => {
			// Read before a click: a browser asks for the permission only right after one.
			const publicKey = await held.plain.publicKey(ctx);
			const now = await subscription();
			const wants = now === undefined ? null : await held.plain.device({ endpoint: now.endpoint }, ctx);
			setKnown({ publicKey, wants: wants ?? NOTHING });
		}),
	);
	useEffect(() => void read(), []);
	const change = (wants: Wants, publicKey: string) =>
		action.run(async (ctx) => {
			setRefused(false);
			if (wantsAny(wants)) {
				const device = await subscribed(publicKey).catch(() => undefined);
				if (device === undefined) return setRefused(true);
				await held.plain.set({ ...device, wants }, ctx);
			} else {
				const now = await subscription();
				if (now !== undefined) {
					await held.plain.set({ endpoint: now.endpoint, wants }, ctx);
					await now.unsubscribe();
				}
			}
			setKnown({ publicKey, wants });
		});
	const wants = known?.wants ?? NOTHING;
	const row = (name: string, label: string, checked: boolean, wanted: (on: boolean) => Wants, usable = true) => (
		<SwitchRow
			checked={checked}
			data={{ "data-owner-tasks-notice": name }}
			disabled={known === undefined || action.pending || !usable}
			label={label}
			onChange={(on) => known && change(wanted(on), known.publicKey)}
		/>
	);
	return (
		<>
			<RowList data={{ "data-tenant-list": "" }}>
				{row("tasks", t("noticeTasks"), wants.tasks, (tasks) => ({ ...wants, tasks }))}
				{row("blocked", t("noticeBlocked"), wants.blocked, (blocked) => ({ ...wants, blocked }))}
				{row("done", t("noticeDone"), wants.done !== "off", (on) => ({
					...wants,
					done: on ? "coordinators" : "off",
				}))}
				{row(
					"coordinators",
					t("noticeCoordinators"),
					wants.done !== "all",
					(on) => ({ ...wants, done: on ? "coordinators" : "all" }),
					wants.done !== "off",
				)}
			</RowList>
			<ErrorLine text={refused ? t("noticeFailed") : action.error} />
		</>
	);
}
