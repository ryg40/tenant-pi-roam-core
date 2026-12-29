// What the window of hc offers while hc has no terminal: a shell and Pi, with one press each. `tenant.hc-window` finds
// this component by its name.

import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, plugin, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { NewShellDialog } from "./dialog.tsx";
import { NO_STATE } from "./hold.ts";
import { messages } from "./messages.ts";
import { HcStartActions } from "./own.ts";
import { hcStartPlugin } from "./plugin.ts";

/** The id of Pi in the list of the programs. */
const PI_ID = "pi";

/** What a page gives. `tenant.hc-window` writes this contract down again: a plugin cannot import from another one. */
export type FirstProps = {
	/** Whether a shell opens without a press when hc never had a terminal. */
	readonly opens: boolean;
};

/** The entry. */
export const FirstTerminal = plugin(hcStartPlugin.name).component<FirstProps>("first-terminal");

/** The two buttons. A new terminal shows in the page that draws them, which takes them away then. */
export function FirstTerminalView({ opens }: FirstProps) {
	const { t } = useMessages(messages);
	const hold = useHeld(HcStartActions, {}, NO_STATE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	/** The name of Pi in the list of the programs, when Pi is there. */
	const [pi, setPi] = useState<string>();
	const [opening, setOpening] = useState(false);
	/** The program of the last press, until its start ended. */
	const [chosen, setChosen] = useState<string>();
	const [refusal, setRefusal] = useState<string>();
	const look = useEffectEvent(async () => {
		const found = await action.overlap((ctx) => held!.plain.programs({ machine: null }, ctx));
		if (found.kind === "done" && found.value.kind === "read")
			setPi(found.value.programs.find(({ id }) => id === PI_ID)?.name);
	});
	const open = useEffectEvent(async () => {
		setOpening(true);
		const opened = await action.overlap((ctx) => held!.plain.openFirst(ctx));
		setOpening(false);
		if (opened.kind !== "done") setRefusal(opened.error);
		else if (opened.value.kind === "refused") setRefusal(t("refusal", opened.value.why, opened.value.detail));
	});
	const isReady = held !== undefined;
	useEffect(() => {
		if (!isReady) return;
		void look();
		if (opens) void open();
	}, [isReady, opens]);
	const button = (program: string, label: string) => (
		<Button
			data-hc-start-first={program}
			disabled={!isReady || opening || chosen !== undefined}
			hierarchy={program === "shell" ? "primary" : "secondary"}
			onClick={() => {
				setRefusal(undefined);
				setChosen(program);
			}}
			pending={chosen === program || (opening && program === "shell")}
		>
			{label}
		</Button>
	);
	return (
		<>
			{button("shell", t("terminal"))}
			{pi === undefined ? null : button(PI_ID, pi)}
			<ErrorLine text={refusal} />
			{chosen === undefined ? null : (
				<NewShellDialog
					machine={null}
					onClose={() => setChosen(undefined)}
					onRefused={setRefusal}
					onStarted={() => {}}
					program={chosen}
				/>
			)}
		</>
	);
}
