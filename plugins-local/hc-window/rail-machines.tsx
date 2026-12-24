// The spaces of the rail below the machine that each is on. This computer comes first, then the others in the order of
// hc, so the keys that count and step through the spaces go from top to bottom. The terminals in no space come last.

import { ButtonLink, IconButton } from "@earendil-works/elanor-react";
import {
	AddIcon,
	ChevronRightIcon,
	ExpandMoreIcon,
	homePath,
	useLinkHref,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { FoldedMachines } from "./hold.ts";
import { messages } from "./messages.ts";
import type { Live, Machine, Space } from "./own.ts";
import { useStartPage } from "./pages.ts";
import { Pill } from "./rail-common.tsx";
import styles from "./rail-machines.module.css";
import { LastChoice, NEW_SPACE } from "./start-dialog.ts";

/** "Spaces", and the way to the start page as the person left it. */
export function SpacesHead() {
	const { t } = useMessages(messages);
	return (
		<div className={styles.head}>
			<h2 className={styles.title}>{t("railSpaces")}</h2>
			<StartLink name={t("newSpace")} />
		</div>
	);
}

/** The machines with their spaces, each drawn by `children`. */
export function MachineGroups({
	live: { machines, spaces },
	current,
	children,
}: {
	readonly live: Live;
	/** Whether the states are those of now. */
	readonly current: boolean;
	readonly children: (space: Space) => ReactNode;
}) {
	const others = new Set(machines.map(({ name }) => name));
	return (
		<>
			<MachineGroup
				current={current}
				machine={null}
				spaces={spaces.filter((one) => one.kind === "space" && !others.has(one.machine))}
			>
				{children}
			</MachineGroup>
			{machines.map((machine) => (
				<MachineGroup
					current={current}
					key={machine.name}
					machine={machine}
					spaces={spaces.filter((one) => one.kind === "space" && one.machine === machine.name)}
				>
					{children}
				</MachineGroup>
			))}
			{spaces.filter(({ kind }) => kind === "loose").map(children)}
		</>
	);
}

function MachineGroup({
	machine,
	spaces,
	current,
	children,
}: {
	/** `null`: this computer. */
	readonly machine: Machine | null;
	readonly spaces: readonly Space[];
	readonly current: boolean;
	readonly children: (space: Space) => ReactNode;
}) {
	const [folded, setFolded] = usePageSlot(FoldedMachines);
	const { t } = useMessages(messages);
	const id = machine?.name ?? "";
	const name = machine?.name ?? t("thisComputer");
	const state = machine?.state ?? "connected";
	const words = t(state === "connecting" ? "machine-connecting" : state);
	const open = !folded.includes(id);
	const fold = () => setFolded((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));
	return (
		<section aria-label={name} data-hc-machine={state}>
			<div className={styles.machine}>
				<Pill
					mark={<span aria-hidden="true" className={styles.dot} />}
					title={`${name}: ${current ? words : t("stateOld")}`}
				>
					{name}
				</Pill>
				{state === "connected" ? (
					<>
						<span className={styles.words} />
						<StartLink choice={{ machine: machine?.name ?? null, space: NEW_SPACE }} name={t("newOn", name)} />
					</>
				) : (
					<span className={styles.words}>{current ? words : null}</span>
				)}
				{spaces.length === 0 ? null : (
					<IconButton
						aria-expanded={open}
						aria-label={t("foldMachine", name)}
						density="compact"
						hierarchy="tertiary"
						onClick={fold}
						title={t("foldMachine", name)}
					>
						{open ? <ExpandMoreIcon /> : <ChevronRightIcon />}
					</IconButton>
				)}
			</div>
			{open ? spaces.map(children) : null}
		</section>
	);
}

/** The "+" to the page of `tenant.hc-start`, with `choice` made there already; nothing without that plugin. */
function StartLink({
	name,
	choice,
}: {
	readonly name: string;
	readonly choice?: { readonly machine: string | null; readonly space: string };
}) {
	const start = useStartPage();
	const linkHref = useLinkHref();
	const [, choose] = usePageSlot(LastChoice);
	if (start === undefined) return null;
	return (
		<ButtonLink
			aria-label={name}
			className={styles.add}
			data-hc-start={choice === undefined ? "" : (choice.machine ?? "here")}
			density="compact"
			hierarchy="tertiary"
			href={linkHref(homePath([], start.id))}
			iconStart={<AddIcon />}
			onClick={() => {
				if (choice !== undefined) choose((last) => ({ ...last, ...choice }));
			}}
			title={name}
		/>
	);
}
