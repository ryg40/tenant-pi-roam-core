// The kit in Settings: its make form ("Override here"), its switches, and for an owner the state of the sources.

import { Button, Stack } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	CheckRow,
	ErrorLine,
	type MakeProps,
	RowHeading,
	RowList,
	RowNote,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMakeState,
	useMe,
	useMessages,
	useOverriddenStart,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { KitKind, PARTS, type Part } from "./contract.ts";
import { messages, type Words } from "./messages.ts";
import { KitSources, type SourceState } from "./own.ts";

type Props = MakeProps<{ readonly off: Part[] }>;

const ALL_ON: readonly Part[] = [];
const READ = ["off"] as const;

/** The make form: the switches of the thing that it overrides, else every part on. */
export function KitMake({ overrides, ...props }: Props) {
	return overrides === undefined ? <MakeForm {...props} start={ALL_ON} /> : <FromThing {...props} thing={overrides} />;
}

function FromThing({ thing, ...props }: Props & { readonly thing: ThingId }) {
	const { start } = useOverriddenStart(
		KitKind,
		props.workspace,
		thing,
		READ,
		({ off }): readonly Part[] => off,
		ALL_ON,
	);
	return start === undefined ? null : <MakeForm {...props} start={start} />;
}

function MakeForm({ blocked, onState, prefill, start }: Props & { readonly start: readonly Part[] }) {
	const { t } = useMessages(messages);
	const [off, setOff] = useState<readonly Part[]>(prefill?.off ?? start);
	useMakeState(onState, () => ({ kind: "ready", input: { off: [...off] } }), [off]);
	return (
		<div data-kit-make>
			<RowNote>{t("note")}</RowNote>
			<Rows
				off={off}
				onSwitch={
					blocked ? undefined : (part, on) => setOff(on ? off.filter((each) => each !== part) : [...off, part])
				}
				row={CheckRow}
			/>
		</div>
	);
}

/** The Settings part: the switches, changed by who has Edit, and the sources for an owner. */
export function KitSettings({ held, readOnly }: ThingSettingsProps<typeof KitKind>) {
	const { t } = useMessages(messages);
	const off = useWatch(held.can.read?.off);
	const edit = readOnly ? undefined : held.can.edit;
	const action = useAction(held);
	const me = useMe();
	if (off === undefined) return null;
	return (
		<Stack aria-busy={action.pending} data-kit-settings gap="xxSmall">
			<RowNote>{t("note")}</RowNote>
			<Rows
				off={off}
				onSwitch={
					edit === undefined || action.pending
						? undefined
						: (part, on) => action.run((ctx) => edit.switchPart({ part, on }, ctx))
				}
			/>
			<ErrorLine text={action.error} />
			{me?.kind === "person" && me.owner ? <Sources /> : null}
		</Stack>
	);
}

function Rows({
	off,
	onSwitch,
	row: Row = SwitchRow,
}: {
	readonly off: readonly Part[];
	readonly onSwitch: ((part: Part, on: boolean) => void) | undefined;
	readonly row?: typeof CheckRow;
}) {
	const { t } = useMessages(messages);
	return (
		<RowList data={{ "data-kit-switches": "" }}>
			{PARTS.map((part) => (
				<Row
					checked={!off.includes(part)}
					data={{ "data-kit-switch": part }}
					description={t(`${part}Line`)}
					key={part}
					label={t(part)}
					onChange={onSwitch === undefined ? undefined : (on) => onSwitch(part, on)}
				/>
			))}
		</RowList>
	);
}

/** The state of each source. The server lets only an owner hold it. */
function Sources() {
	const { t } = useMessages(messages);
	const hold = useHeld(KitSources, {}, ["sources"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(held);
	const sources = held?.data.sources ?? null;
	return (
		<>
			<RowHeading>{t("sources")}</RowHeading>
			{sources === null ? <RowNote>{t("checking")}</RowNote> : null}
			<ul data-kit-sources style={{ listStyle: "none", margin: 0, padding: 0 }}>
				{(sources ?? []).map((state) => (
					<li key={state.source}>
						<RowNote>
							<strong>{t("source", state.source)}</strong>: {stateText(t, state)}
						</RowNote>
					</li>
				))}
			</ul>
			{held === undefined || sources === null ? null : (
				<div>
					<Button
						disabled={action.pending}
						hierarchy="secondary"
						onClick={() => action.run((ctx) => held.plain.check(ctx))}
					>
						{t("check")}
					</Button>
				</div>
			)}
			<ErrorLine text={action.error} />
		</>
	);
}

function stateText(t: Words, state: SourceState): string {
	if (state.kind === "ready") return state.count === null ? t("ready") : t("readyCount", state.count);
	return state.source === "rules" ? t("rulesFailed", state.why) : t("failed", state.why);
}
