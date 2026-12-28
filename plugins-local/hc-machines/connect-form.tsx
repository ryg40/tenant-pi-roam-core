// The form that connects a machine, with what the press does before it, and the last try until it worked.

import { Button, Notice } from "@earendil-works/elanor-react";
import { ErrorLine, InputRow, PickRow, RowList, RowNote, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { HeldMachines } from "./hold.ts";
import styles from "./machines-view.module.css";
import { messages } from "./messages.ts";
import { type Attempt, type Hosts, isHost, type Machine, type Why } from "./own.ts";
import { TerminalCommand } from "./terminal-command.tsx";

/** The value of the choice that is no host: no host name has a slash. */
const OTHER = "/other";

/** The form. */
export function ConnectForm({
	held,
	machines,
	now,
}: {
	readonly held: HeldMachines;
	readonly machines: readonly Machine[];
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const hosts = useHosts(held);
	const [picked, setPicked] = useState<string>();
	const [typed, setTyped] = useState("");
	const [answer, setAnswer] = useState<string>();
	const { attempt } = held.data;
	const listed = (host: string) => machines.some(({ target, name }) => target === host || name === host);
	const offered = hosts?.kind === "read" ? hosts.hosts.filter((host) => !listed(host)) : [];
	const free = hosts !== undefined && (offered.length === 0 || picked === OTHER);
	const host = free ? typed.trim() : picked !== undefined && offered.includes(picked) ? picked : "";
	const connecting = action.pending || attempt?.kind === "connecting";
	const connect = async () => {
		if (!isHost(host) || connecting) return;
		setAnswer(undefined);
		const result = await action.run((ctx) => held.plain.connect({ host }, ctx));
		if (result.kind !== "done") return;
		if (result.value.kind === "refused") {
			// Each other refusal shows as the last try, on every page.
			if (result.value.why === "busy") setAnswer(t("refusal", "busy"));
			return;
		}
		setPicked(undefined);
		setTyped("");
		setAnswer(t("done", result.value.name));
	};
	return (
		<form
			className={styles.form}
			data-hc-machines-form=""
			onSubmit={(event) => {
				event.preventDefault();
				void connect();
			}}
		>
			<RowList data={{ "data-tenant-list": "" }}>
				{offered.length === 0 ? null : (
					<PickRow
						data={{ "data-hc-machines-host": "" }}
						description={t("hostFrom")}
						label={t("host")}
						onPick={setPicked}
						options={[
							...offered.map((one) => ({ value: one, label: one })),
							{ value: OTHER, label: t("otherHost") },
						]}
						placeholder={t("choose")}
						value={picked ?? ""}
					/>
				)}
				{free ? (
					<InputRow
						data={{ "data-hc-machines-typed": "" }}
						label={t("typeHost")}
						onChange={setTyped}
						onSubmit={() => void connect()}
						placeholder={t("hostHint")}
						value={typed}
					/>
				) : null}
			</RowList>
			{hosts?.kind === "failed" ? <RowNote>{t("hostsFailed")}</RowNote> : null}
			{hosts?.kind === "read" && offered.length === 0 ? <RowNote>{t("noHosts")}</RowNote> : null}
			{host !== "" && !isHost(host) ? <ErrorLine text={t("badHost")} /> : null}
			<p className={styles.does} data-hc-machines-does="">
				{t("does", isHost(host) ? host : "")}
			</p>
			<div className={styles.submit}>
				<Button data-hc-machines-connect="" disabled={!isHost(host)} pending={connecting} type="submit">
					{t("connectAct")}
				</Button>
			</div>
			<div aria-live="polite" className={styles.form}>
				{answer === undefined ? null : <RowNote data={{ "data-hc-machines-answer": "" }}>{answer}</RowNote>}
				<ErrorLine text={action.error} />
				{attempt === null ? null : <LastTry attempt={attempt} held={held} now={now} />}
			</div>
		</form>
	);
}

/** The refusals after which `hc machine add` in a terminal goes on: there it can ask the owner. */
const ASKS: ReadonlySet<Why> = new Set(["login", "host-key", "hc-missing", "incompatible"]);

/** The last try: how long it goes on, or why it failed and what to do. */
function LastTry({
	attempt,
	held,
	now,
}: {
	readonly attempt: Attempt;
	readonly held: HeldMachines;
	readonly now: number;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	if (attempt.kind === "connecting") return <Trying attempt={attempt} />;
	const { host, at, refusal } = attempt;
	return (
		<div className={styles.form} data-hc-machines-failed={refusal.why}>
			<Notice.Root semantic="warning">
				<Notice.Icon />
				<Notice.Title>{t("failed", host, t("time", Math.max(0, now - at)))}</Notice.Title>
				<Notice.Actions>
					<Notice.Action
						data-hc-machines-dismiss=""
						onClick={() => void action.run((ctx) => held.plain.dismiss(ctx))}
					>
						{t("dismiss")}
					</Notice.Action>
				</Notice.Actions>
			</Notice.Root>
			<div className={styles.away}>
				<p>{t("refusal", refusal.why)}</p>
				{ASKS.has(refusal.why) ? <TerminalCommand command={`hc machine add ${host}`} /> : null}
				{refusal.detail === "" ? null : <p>{t("detail", refusal.detail)}</p>}
			</div>
		</div>
	);
}

/** A try that goes on, with its seconds: hc tells nothing before its end. */
function Trying({ attempt: { host, at } }: { readonly attempt: Attempt }) {
	const { t } = useMessages(messages);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1_000);
		return () => clearInterval(timer);
	}, []);
	return (
		<div className={styles.form} data-hc-machines-trying={host}>
			<Notice.Root semantic="information">
				<Notice.Icon />
				<Notice.Title>{t("trying", host)}</Notice.Title>
			</Notice.Root>
			<div className={styles.away}>
				<p>{t("tryingFor", Math.max(0, Math.floor((now - at) / 1_000)))}</p>
			</div>
		</div>
	);
}

/** The hosts of the SSH configuration, read when the form shows; `undefined` until then. */
function useHosts(held: HeldMachines): Hosts | undefined {
	const action = useAction(held);
	const [hosts, setHosts] = useState<Hosts>();
	const load = useEffectEvent(async () => {
		const result = await action.overlap((ctx) => held.plain.hosts({}, ctx));
		setHosts(result.kind === "done" ? result.value : { kind: "failed" });
	});
	useEffect(() => {
		void load();
	}, []);
	return hosts;
}
