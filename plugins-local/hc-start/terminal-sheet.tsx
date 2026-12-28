// The actions of one terminal. Each sends the terminal as it shows here, and the server does nothing when it is no
// longer so.

import type { Context } from "@earendil-works/pi-roam/v1";
import {
	ActionRow,
	ErrorLine,
	InputRow,
	KeepIcon,
	KeepOffIcon,
	PickRow,
	RowList,
	RowSheet,
	TerminalIcon,
	useAction,
	useMessages,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { LiveBoard } from "./board.ts";
import { CloseSheet } from "./close-sheet.tsx";
import { type HeldStart, type Refusal, useTerminalPath } from "./hold.ts";
import { messages, type Words } from "./messages.ts";
import type { Changed, Terminal } from "./own.ts";

/** The sheet of a terminal's actions. */
export function TerminalSheet({ onClose, ...actions }: ActionsProps & { readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const { terminal } = actions;
	return (
		<RowSheet
			data={{ "data-hc-start-actions": terminal.address, "data-tenant-page": "" }}
			Icon={TerminalIcon}
			line={lineOf(terminal, t)}
			onClose={onClose}
			title={terminal.title}
		>
			{() => <TerminalActions {...actions} />}
		</RowSheet>
	);
}

/** What the sheet of a terminal says under its title. */
export function lineOf({ program, address, state }: Terminal, t: Words): string {
	return `${program} · ${address} · ${t("state", state)}`;
}

type ActionsProps = {
	readonly held: HeldStart;
	readonly board: LiveBoard;
	readonly terminal: Terminal;
	/** The owner closed the terminal here: also its helpers. */
	readonly onEnded?: (addresses: readonly string[]) => void;
};

/** The rows of a terminal's actions. */
export function TerminalActions({ held, board, terminal, onEnded }: ActionsProps) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const terminalPath = useTerminalPath();
	const [name, setName] = useState(terminal.name);
	const [refusal, setRefusal] = useState<Refusal>();
	const [closing, setClosing] = useState(false);
	const { address, created, tab } = terminal;
	const shown = { address, created };
	const send = async (call: (ctx: Context) => Promise<Changed>) => {
		setRefusal(undefined);
		const result = await action.run(call);
		if (result.kind === "done" && result.value.kind === "refused") setRefusal(result.value);
	};
	const rename = () => {
		if (tab !== "" && name.trim() !== terminal.name)
			void send((ctx) => held.plain.rename({ ...shown, tab, name }, ctx));
	};
	const places = placesFor(board, terminal);
	return (
		<>
			<RowList data={{ "data-tenant-list": "" }}>
				{terminalPath === undefined ? null : (
					<ActionRow Icon={TerminalIcon} href={terminalPath(address)} label={t("openTerminal")} />
				)}
				<ActionRow
					data={{ "data-hc-start-pin": "" }}
					disabled={action.pending}
					Icon={terminal.pinned ? KeepOffIcon : KeepIcon}
					label={t(terminal.pinned ? "unpin" : "pin")}
					onChoose={() => void send((ctx) => held.plain.pin({ ...shown, pinned: !terminal.pinned }, ctx))}
				/>
				{terminal.unseen ? (
					<ActionRow
						data={{ "data-hc-start-seen": "" }}
						disabled={action.pending}
						Icon={VisibilityIcon}
						label={t("markSeen")}
						onChoose={() => void send((ctx) => held.plain.markSeen({ ...shown, turn: terminal.turn }, ctx))}
					/>
				) : null}
				{tab === "" ? null : (
					<>
						<InputRow
							data={{ "data-hc-start-rename": "" }}
							label={t(terminal.shares ? "namePane" : "nameTab")}
							onChange={(value) => setName(value.slice(0, 64))}
							onSubmit={rename}
							value={name}
						/>
						{name.trim() === terminal.name ? null : (
							<ActionRow
								data={{ "data-hc-start-save": "" }}
								disabled={action.pending}
								label={t("save")}
								onChoose={rename}
							/>
						)}
					</>
				)}
				{places.length === 0 ? null : (
					<PickRow
						data={{ "data-hc-start-move": "" }}
						label={t("move")}
						onPick={(value) => {
							const place = places[Number(value)];
							if (place === undefined || action.pending) return;
							const { toSpace, toTab } = place;
							void send((ctx) => held.plain.move({ ...shown, tab, toSpace, toTab }, ctx));
						}}
						options={places.map((place, index) => ({
							value: `${index}`,
							label:
								place.toTab === null
									? t("newTabIn", place.spaceName)
									: t("tabIn", place.spaceName, place.tabName),
						}))}
						placeholder={t("moveChoose")}
						value=""
					/>
				)}
				<ActionRow
					danger
					data={{ "data-hc-start-close": "" }}
					disabled={action.pending}
					label={t("close")}
					onChoose={() => setClosing(true)}
				/>
			</RowList>
			<ErrorLine text={refusal === undefined ? action.error : t("refusal", refusal.why, refusal.detail)} />
			{closing ? (
				<CloseSheet
					held={held}
					onClose={() => setClosing(false)}
					onEnded={onEnded}
					tab={null}
					terminals={[terminal]}
				/>
			) : null}
		</>
	);
}

/** The places that the terminal can go to: a terminal stays on its machine, as in Herdr. */
function placesFor({ spaces }: LiveBoard, { machine, tab, space, shares }: Terminal) {
	return spaces
		.filter((one) => one.machine === machine)
		.flatMap((one) => [
			...one.tabs
				.filter(({ id }) => id !== tab)
				.map(({ id, name }) => ({ toSpace: one.id, toTab: id, spaceName: one.name, tabName: name })),
			// Alone in its tab, a new tab of the same space changes nothing.
			...(one.id === space && !shares ? [] : [{ toSpace: one.id, toTab: null, spaceName: one.name, tabName: "" }]),
		]);
}
