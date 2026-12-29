// The sound and the system notice for an agent, on each page of an owner, and their switches on the Agents page.

import { Heading } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	type Held,
	navigate,
	RowList,
	SwitchRow,
	useEvents,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import styles from "./agents-view.module.css";
import { useAgentPath, useAgents, useOwner, useWants } from "./hold.ts";
import { messages } from "./messages.ts";
import type { HcAgents } from "./own.ts";
import { playSound, readySound } from "./sound.ts";
import { hearTaken, showNotice, tell } from "./tell.ts";

const READ = [] as const;

/** Draws nothing; only an owner's page has it at work. */
export function Notices() {
	const owner = useOwner();
	const agents = useAgents(READ);
	return owner && agents.kind === "ready" ? <Listening held={agents.held} /> : null;
}

function Listening({ held }: { readonly held: Held<typeof HcAgents, typeof READ> }) {
	const [wants] = useWants();
	const agentPath = useAgentPath();
	const { t } = useMessages(messages);
	useSoundReady(wants.sound);
	useEffect(() => hearTaken(), []);
	useEvents(held.plain.called, ({ value: call, at }) => {
		const open = () => navigate(agentPath(call.address));
		void tell(call, at, wants, { title: t("called", call.why, call.title), body: call.space, open });
	});
	return null;
}

/** Makes the sound ready at the first click or key on the page, while `wanted`. */
function useSoundReady(wanted: boolean): void {
	useEffect(() => {
		if (!wanted) return;
		const ready = () => void readySound();
		// After an update of the plugin the page has its click already.
		if (navigator.userActivation?.hasBeenActive) ready();
		window.addEventListener("click", ready, true);
		window.addEventListener("keydown", ready, true);
		return () => {
			window.removeEventListener("click", ready, true);
			window.removeEventListener("keydown", ready, true);
		};
	}, [wanted]);
}

/** Why this browser can have no notices, by the name of its text; `undefined`: it can. */
function obstacle(): "noticeInsecure" | "noticeMissing" | undefined {
	if (!window.isSecureContext) return "noticeInsecure";
	return "Notification" in window ? undefined : "noticeMissing";
}

/** The switches of this browser. Each one that goes on shows at once what it does. */
export function NoticeSwitches() {
	const [wants, setWants] = useWants();
	const [failed, setFailed] = useState<"noticeNoAnswer" | "noticeMissing">();
	const { t } = useMessages(messages);
	const why = obstacle();
	const permission = usePermission();
	const denied = permission === "denied";
	const setSound = async (sound: boolean) => {
		setWants({ sound });
		if (!sound) return;
		await readySound();
		await playSound("done");
	};
	const setNotice = async (notice: boolean) => {
		setFailed(undefined);
		if (notice) {
			// Asked for only here: a browser refuses the question without a click.
			const answer = await Notification.requestPermission();
			if (answer === "default") setFailed("noticeNoAnswer");
			if (answer !== "granted") return;
			try {
				showNotice({ title: t("noticeTry"), body: t("noticeTryWhat"), open: () => {} }, "try");
			} catch {
				setFailed("noticeMissing");
				return;
			}
		}
		setWants({ notice });
	};
	return (
		<section className={styles.notices} data-hc-agents-notices={permission ?? ""} data-tenant-card="">
			<Heading data-tenant-section="" level={2} size={5}>
				{t("notices")}
			</Heading>
			<p className={styles.quiet}>{t("noticesWhat")}</p>
			<div className={styles.switches}>
				<RowList data={{ "data-tenant-list": "" }}>
					<SwitchRow
						checked={wants.sound && window.isSecureContext}
						data={{ "data-hc-agents-switch": "sound" }}
						disabled={!window.isSecureContext}
						label={t("sound")}
						onChange={(on) => void setSound(on)}
					/>
					<SwitchRow
						checked={wants.notice && permission === "granted"}
						data={{ "data-hc-agents-switch": "notice" }}
						disabled={why !== undefined || denied}
						label={t("notice")}
						onChange={(on) => void setNotice(on)}
					/>
				</RowList>
				{why === undefined && !denied ? null : <p className={styles.quiet}>{t(why ?? "noticeDenied")}</p>}
				{failed === undefined || denied ? null : (
					<div data-semantic="negative" data-tenant-notice="">
						<ErrorLine text={t(failed)} />
					</div>
				)}
			</div>
		</section>
	);
}

/** The browser's permission for notices, also after the person changed it in the browser's settings. */
function usePermission(): NotificationPermission | undefined {
	const read = () => ("Notification" in window ? Notification.permission : undefined);
	const [permission, setPermission] = useState(read);
	const changed = useEffectEvent(() => setPermission(read()));
	useEffect(() => {
		const ended = new AbortController();
		void navigator.permissions?.query({ name: "notifications" }).then(
			(status) => status.addEventListener("change", () => changed(), { signal: ended.signal }),
			// A browser that does not know this name refuses it: then a change shows at the next visit.
			() => {},
		);
		return () => ended.abort();
	}, []);
	return permission;
}
