// "Find prompts" in the Prompt Builder: the question to the model, what it answers, and which model that is. An answer only
// changes the list of the chosen prompts, and only when the person did not change it since the press.

import { Button } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, useAction, useHeld, useMessages, usePageSlot, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useState } from "react";
import styles from "./builder.module.css";
import { FoundSlot, type HeldFinding, Reasons } from "./hold.ts";
import { shortName } from "./library.ts";
import { messages } from "./messages.ts";
import { Finding, type Pick } from "./own-finding.ts";

const MODEL = ["model"] as const;
const INFO = ["info"] as const;

type FindProps = {
	readonly request: string;
	/** The chosen prompts, as the page keeps them: another value after each change. */
	readonly selected: readonly string[];
	readonly titleOf: (name: string) => string;
	readonly onSelect: (names: readonly string[]) => void;
};

/** The part, once the server has it. */
export function FindPart(props: FindProps) {
	const { t } = useMessages(messages);
	const hold = useHeld(Finding, {}, MODEL);
	switch (hold.kind) {
		case "loading":
			return null;
		case "ready":
			return <Find {...props} held={hold.held} />;
		// The person can still choose by hand.
		case "failed":
		case "unavailable":
			return <ErrorLine text={t("findNotThere")} />;
	}
}

function Find({ held, request, selected, titleOf, onSelect }: FindProps & { readonly held: HeldFinding }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [found, setFound] = usePageSlot(FoundSlot);
	const [, setReasons] = usePageSlot(Reasons);
	const { model } = held.data;
	const isWorking = found.kind === "working";
	const take = (picks: readonly Pick[]) => {
		onSelect(picks.map(({ name }) => name));
		setReasons(Object.fromEntries(picks.map(({ name, why }) => [name, why])));
		setFound({ kind: "taken" });
	};
	// A list that is another one than at the press is a change of the person: then the answer waits for "Take these".
	const isUnchanged = found.kind === "done" && found.at === selected && found.picks.length > 0;
	// biome-ignore lint/correctness/useExhaustiveDependencies: one time for each answer.
	useEffect(() => {
		if (isUnchanged) take(found.picks);
	}, [isUnchanged]);
	const ask = async (choice: ModelChoice) => {
		const id = uuidv7();
		setFound({ kind: "working", id, at: selected });
		const ended = await action.overlap((ctx) => held.plain.find({ id, request, choice }, ctx));
		const next = ended.kind === "done" ? ended.value : ({ kind: "lost" } as const);
		setFound((now) =>
			now.kind !== "working" || now.id !== id ? now : next.kind === "done" ? { ...next, at: now.at } : next,
		);
	};
	return (
		<div className={styles.find} data-prompts-find-state={found.kind}>
			<div className={styles.line}>
				{isWorking ? (
					<Button
						data-prompts-find-stop=""
						density="compact"
						hierarchy="secondary"
						key="stop"
						onClick={() => void action.overlap((ctx) => held.plain.stop({ id: found.id }, ctx))}
					>
						{t("findStop")}
					</Button>
				) : (
					<Button
						data-prompts-find=""
						density="compact"
						disabled={request.trim() === "" || model.kind !== "model"}
						focusableWhenDisabled
						hierarchy="secondary"
						key="find"
						onClick={() => {
							if (model.kind === "model") void ask(model.choice);
						}}
					>
						{t("findPrompts")}
					</Button>
				)}
				<output className={styles.quiet} data-prompts-find-said="">
					{saidOf()}
				</output>
			</div>
			{found.kind === "done" && !isUnchanged && found.picks.length > 0 ? (
				<div className={styles.beside} data-prompts-beside="">
					<p>{t("findBeside")}</p>
					<ul>
						{found.picks.map(({ name, why }) => (
							<li key={name}>
								<strong>{shortName(titleOf(name))}</strong> <span className={styles.quiet}>{why}</span>
							</li>
						))}
					</ul>
					<Button data-prompts-take="" density="compact" hierarchy="secondary" onClick={() => take(found.picks)}>
						{t("findTake")}
					</Button>
				</div>
			) : null}
			<ErrorLine text={action.error} />
			<ModelLine held={held} />
		</div>
	);

	function saidOf(): string {
		switch (found.kind) {
			case "working":
				return t("findWorking");
			case "failed":
				return t("findWhy", found.why);
			case "stopped":
				return t("findStopped");
			case "lost":
				return action.error === undefined ? t("findLost") : "";
			case "done":
				if (found.picks.length > 0) return "";
				return selected.length === 0 ? t("findNone") : t("findNoneKept");
			case "idle":
			case "taken":
				return "";
			default:
				return found satisfies never;
		}
	}
}

/** Which model answers, what goes to it, and the way to another one. */
function ModelLine({ held }: { readonly held: HeldFinding }) {
	const { t } = useMessages(messages);
	const { model } = held.data;
	const [isOpen, setIsOpen] = useState(false);
	if (model.kind === "reading") return <p className={styles.quiet}>{t("findReading")}</p>;
	return (
		<>
			<p className={styles.quiet} data-prompts-model="">
				{model.kind === "none" ? t("findNoModel") : t("findModel", model)}{" "}
				{model.kind === "model" && model.from === "sessions" ? `${t("findNoLight")} ` : null}
				<button
					aria-expanded={isOpen}
					aria-label={t("findChangeName")}
					data-prompts-model-change=""
					onClick={() => setIsOpen(!isOpen)}
					type="button"
				>
					{t(isOpen ? "findChangeEnd" : "findChange")}
				</button>
			</p>
			{isOpen ? <ModelChooser held={held} /> : null}
		</>
	);
}

function ModelChooser({ held }: { readonly held: HeldFinding }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const place = useWorkspace(PI_WORKSPACE, INFO);
	// The models are listed by the id of Pi itself, not by its general name.
	const pi = place.kind === "ready" ? place.held.data.info.workspace : undefined;
	const models = useSessionModels(pi, "new");
	const { model } = held.data;
	const choose = (choice: ModelChoice | null) => void action.overlap((ctx) => held.plain.choose({ choice }, ctx));
	return (
		<div className={styles.line}>
			<ModelPicker
				{...(pi !== undefined && { addProvidersAt: pi })}
				models={models.kind === "ready" ? models.rows : undefined}
				onChange={choose}
				value={model.kind === "model" ? model.choice : null}
			/>
			{model.kind === "model" && model.from === "chosen" ? (
				<Button data-prompts-model-usual="" density="compact" hierarchy="tertiary" onClick={() => choose(null)}>
					{t("findUsual")}
				</Button>
			) : null}
			<ErrorLine text={action.error} />
		</div>
	);
}
