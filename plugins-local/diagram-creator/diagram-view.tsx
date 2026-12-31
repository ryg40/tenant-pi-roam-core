// The page: who may see it, the choices, the diagram, and its files.

import { Button, ButtonLink, Dropdown, EmptyState, SegmentedControl, Switch } from "@earendil-works/elanor-react";
import {
	type AppProps,
	DownloadIcon,
	NotAvailable,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useId, useLayoutEffect, useMemo, useState } from "react";
import styles from "./diagram.module.css";
import { Diagram, useMeasure, useNarrow, useTheme } from "./diagram.tsx";
import { draw } from "./draw.ts";
import { EXAMPLE } from "./example.ts";
import { pngFile, save, svgFile } from "./export.ts";
import {
	EXAMPLE_VIEW,
	type Place,
	type Source,
	STYLES,
	type StyleChoice,
	useArchitecturePath,
	useSource,
} from "./hold.ts";
import { type Subject, tallScene, wideScene } from "./layout.ts";
import type { Theme } from "./look.ts";
import { messages, type Texts } from "./messages.ts";
import { type Level, type PlanWords, type Sheet, subjectsOf } from "./plan.ts";
import { thingsOf, viewsOf } from "./read-view.ts";
import { canShow, LEVELS_OF, sheetOf, TEMPLATES, type Template } from "./templates.ts";
import { type Things, withoutNames } from "./things.ts";

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function DiagramView({ focus, route }: AppProps<Place>) {
	const links = useLinks();
	const me = useMe();
	const source = useSource();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	return <Desk onPlace={route.go} place={route.value} source={source} />;
}

/** What the page draws: things, with a word above the diagram when they are the example, or why there is nothing. */
type Shown =
	| { readonly kind: "things"; readonly things: Things; readonly view: string; readonly note: string | undefined }
	| { readonly kind: "none"; readonly view: string; readonly why: string };

function shownOf(source: Source, view: string | undefined, t: Texts): Shown {
	const example = (note?: string): Shown => ({ kind: "things", things: EXAMPLE, view: EXAMPLE_VIEW, note });
	if (view === EXAMPLE_VIEW) return example();
	switch (source.kind) {
		case "reading":
			return { kind: "none", view: view ?? "", why: t("reading") };
		case "missing":
			return example(t("missing"));
		case "opening":
			return example(t("opening"));
		case "broken":
			return example(t("broken", source.code));
		case "ready": {
			const { shape, records } = source;
			const first = viewsOf(shape, t("all"))[0];
			if (first === undefined) return example(t("noViews"));
			if (records.length === 0) return example(t("empty"));
			// The address has an empty view when a person chose something before the tables were there.
			const id = view || first.id;
			const things = thingsOf(shape, records, id, t("neutralTitle"));
			if (things === undefined) return { kind: "none", view: id, why: t("goneView") };
			if (things.shown.length === 0) return { kind: "none", view: id, why: t("emptyView") };
			return { kind: "things", things, view: id, note: undefined };
		}
	}
}

/** The page of an owner, for the tables `source`. */
export function Desk({
	source,
	place,
	onPlace,
}: {
	readonly source: Source;
	readonly place: Place;
	readonly onPlace: (place: Place) => void;
}) {
	const { t } = useMessages(messages);
	const [isHidden, setHidden] = useState(false);
	const [isFull, setFull] = useState(false);
	/** The cluster that the person pressed in the level Overview. */
	const [near, setNear] = useState<string>();
	const shown = useMemo(() => shownOf(source, place.view, t), [source, place.view, t]);
	const things = useMemo(() => {
		if (shown.kind === "none") return undefined;
		const words = {
			title: t("neutralTitle"),
			thing: t("neutralThing"),
			group: t("neutralGroup"),
			network: t("neutralNetwork"),
		};
		return isHidden ? withoutNames(shown.things, words) : shown.things;
	}, [shown, isHidden, t]);
	const { template, style, level } = place;
	const subjects = useMemo(
		() => (things === undefined ? [] : subjectsOf(things).filter((one) => canShow(template, one.subject))),
		[things, template],
	);
	const pageTheme = useTheme();
	const theme = style === "theme" ? pageTheme : style;
	const { view } = shown;
	const note = shown.kind === "things" ? shown.note : undefined;
	const subject = useMemo(() => {
		if (level !== "detail" || things === undefined || shown.kind === "none") return undefined;
		// With a note, the example stands in for the tables that the address means: it has none of their records.
		const asked = shown.note === undefined ? place.subject : undefined;
		// Without names the groups have another order: the first one is always that of the diagram with names.
		const first = subjectsOf(shown.things).find((one) => canShow(template, one.subject));
		const wanted = asked ?? (first === undefined ? undefined : inAddress(first.subject, shown.things));
		return wanted === undefined ? undefined : subjectAt(wanted, things);
	}, [level, template, things, shown, place]);
	const sheet = useMemo(
		() => (things === undefined ? undefined : sheetOf({ things, template, level, subject }, wordsOf(t))),
		[things, template, level, subject, t],
	);
	const go = useCallback(
		(next: Subject) => {
			if (things === undefined) return;
			if (level === "overview" && next.kind === "cluster") {
				setNear(next.id);
				onPlace({ view, template, style, level: "services", subject: undefined });
				return;
			}
			// A template without this subject leaves it to the one for all.
			const to = canShow(template, next) ? template : "all";
			onPlace({ view, template: to, style, level: "detail", subject: inAddress(next, things) });
		},
		[level, template, style, view, onPlace, things],
	);
	const views = (source.kind === "ready" ? viewsOf(source.shape, t("all")) : []).map(({ id, name }, at) => ({
		id,
		name: isHidden ? t("neutralView", at + 1) : name,
	}));
	return (
		<div className={styles.page} data-diagram-creator="">
			<div className={styles.bar}>
				<Choice
					choices={[...views, { id: EXAMPLE_VIEW, name: t("example") }]}
					label={t("view")}
					mark="view"
					onChoose={(next) => onPlace({ view: next, template, style, level, subject: undefined })}
					value={view}
				/>
				<Choice<Template>
					choices={TEMPLATES.map((id) => ({ id, name: t(TEMPLATE_NAMES[id]) }))}
					isLabelled
					label={t("template")}
					mark="template"
					onChoose={(next) => {
						setNear(undefined);
						// Each template has the level Services; a subject stays only where it has a meaning.
						const keeps = subject !== undefined && place.subject !== undefined && canShow(next, subject);
						const to = LEVELS_OF[next].includes(level) ? level : "services";
						onPlace({ view, template: next, style, level: to, subject: keeps ? place.subject : undefined });
					}}
					value={template}
				/>
				<SegmentedControl.Root<Level>
					aria-label={t("level")}
					onValueChange={([next]) => {
						if (next === undefined) return;
						setNear(undefined);
						onPlace({ view, template, style, level: next, subject: undefined });
					}}
					value={[level]}
				>
					{LEVELS_OF[template].map((one) => (
						<SegmentedControl.Item data-diagram-level={one} key={one} value={one}>
							{t(one)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
				{subject === undefined ? null : (
					<Choice
						choices={subjects.map(({ subject: one, name }) => ({ id: keyOf(one), name }))}
						label={t("subject")}
						mark="subject"
						onChoose={(key) => {
							const next = subjects.find(({ subject: one }) => keyOf(one) === key);
							if (next !== undefined) go(next.subject);
						}}
						value={keyOf(subject)}
					/>
				)}
				<Choice<StyleChoice>
					choices={STYLES.map((id) => ({ id, name: t(STYLE_NAMES[id]) }))}
					isLabelled
					label={t("style")}
					mark="style"
					onChoose={(next) => onPlace({ ...place, view, style: next })}
					value={style}
				/>
				<span className={styles.space} />
				<Hide isHidden={isHidden} onChange={setHidden} />
				{sheet === undefined ? null : (
					<Files
						{...{ sheet, theme, template, isFull }}
						name={fileName(template, level)}
						onFull={() => setFull(!isFull)}
					/>
				)}
			</div>
			{note === undefined ? null : <Note text={note} />}
			{sheet === undefined ? (
				<Empty text={shown.kind === "none" ? shown.why : t(nothingFor(template, level, subject))} />
			) : (
				<Stage {...{ sheet, theme, template, near, isFull }} onGo={go} />
			)}
		</div>
	);
}

/** `subject` of an address, for the plan: the address has a cluster by a record in it, the plan by its group. */
const subjectAt = ({ kind, id }: Subject, { shown }: Things): Subject => ({
	kind,
	// No group has an empty name: the page then says that this one is gone.
	id: kind === "host" ? id : (shown.find((thing) => thing.id === id)?.group ?? ""),
});

/** `subject` as the address has it: never the name of a group, which can name a person. */
const inAddress = ({ kind, id }: Subject, { shown }: Things): Subject => ({
	kind,
	id: kind === "host" ? id : shown.find(({ group }) => group === id)!.id,
});

const keyOf = ({ kind, id }: Subject) => `${kind}:${id}`;

const TEMPLATE_NAMES = {
	all: "templateAll",
	network: "templateNetwork",
	compute: "templateCompute",
	services: "templateServices",
} as const satisfies Record<Template, string>;

const STYLE_NAMES = {
	theme: "styleTheme",
	light: "styleLight",
	dark: "styleDark",
} as const satisfies Record<StyleChoice, string>;

/** Why a template shows nothing for a view with records. */
function nothingFor(template: Template, level: Level, subject: Subject | undefined) {
	if (template === "compute" && subject === undefined) return level === "detail" ? "noGuests" : "noHosts";
	return template === "services" && level !== "detail" ? "noApps" : "goneSubject";
}

const fileName = (template: Template, level: Level) =>
	template === "all" ? `diagram-${level}` : `diagram-${template}-${level}`;

function wordsOf(t: Texts): PlanWords {
	return {
		runsOn: t("runsOn"),
		connectedTo: t("connectedTo"),
		holds: t("holds"),
		address: t("address"),
		network: t("network"),
		system: t("system"),
		hardware: t("hardware"),
		role: t("role"),
		port: t("port"),
		internet: t("internet"),
		gear: t("gear"),
		noConnection: t("noConnection"),
		noHost: t("noHost"),
		guests: t("guests"),
		accelerators: t("accelerators"),
		processor: t("processor"),
		memory: t("memory"),
		storage: t("storage"),
		band: t("band"),
		wayIn: t("wayIn"),
		shared: t("shared"),
		aboutNetwork: t("aboutNetwork"),
		aboutCompute: t("aboutCompute"),
		aboutServices: t("aboutServices"),
		runHere: (count) => t("runHere", count),
		things: (count) => t("things", count),
		groups: (count) => t("groups", count),
	};
}

/** The names of the lines. Only in the templates All and Network, the links "Connected to" are the network. */
const legendOf = (t: Texts, template: Template) => ({
	network: t(template === "all" || template === "network" ? "legendNetwork" : "connectedTo"),
	runs: t("legendRuns"),
});

/** What the page and the files draw, and how. */
type Painted = { readonly sheet: Sheet; readonly theme: Theme; readonly template: Template };

function Stage({
	sheet,
	theme,
	template,
	near,
	isFull,
	onGo,
}: Painted & {
	readonly near: string | undefined;
	readonly isFull: boolean;
	readonly onGo: (subject: Subject) => void;
}) {
	const { t } = useMessages(messages);
	const measure = useMeasure();
	const isNarrow = useNarrow();
	const nameOf = useCallback((name: string) => t("open", name), [t]);
	const drawn = useMemo(() => {
		const scene = isNarrow ? tallScene(sheet.plan) : wideScene(sheet.plan);
		return draw(sheet, scene, { theme, measure, legend: legendOf(t, template) });
	}, [sheet, isNarrow, theme, template, measure, t]);
	return (
		<div className={styles.stage}>
			<Diagram {...{ drawn, near, onGo, nameOf }} isFull={isFull && !isNarrow} label={t("diagram", sheet.title)} />
		</div>
	);
}

/** The buttons for the size on the page and for the files: always the wide diagram, also on a phone. */
function Files({
	sheet,
	theme,
	template,
	name,
	isFull,
	onFull,
}: Painted & {
	readonly name: string;
	readonly isFull: boolean;
	readonly onFull: () => void;
}) {
	const { t } = useMessages(messages);
	const measure = useMeasure();
	const isNarrow = useNarrow();
	const [isFailed, setFailed] = useState(false);
	const write = async (make: typeof svgFile, ending: string) => {
		setFailed(false);
		try {
			const drawn = draw(sheet, wideScene(sheet.plan), { theme, measure, legend: legendOf(t, template) });
			save(await make(drawn), `${name}.${ending}`);
		} catch {
			setFailed(true);
		}
	};
	return (
		<div className={styles.save}>
			{isNarrow ? null : (
				<Button hierarchy="tertiary" onClick={onFull}>
					{t(isFull ? "fit" : "full")}
				</Button>
			)}
			<Button
				aria-label={t("saveSvg")}
				hierarchy="secondary"
				iconStart={<DownloadIcon />}
				onClick={() => void write(svgFile, "svg")}
			>
				{t("svg")}
			</Button>
			<Button
				aria-label={t("savePng")}
				hierarchy="secondary"
				iconStart={<DownloadIcon />}
				onClick={() => void write(pngFile, "png")}
			>
				{t("png")}
			</Button>
			{isFailed ? <span role="alert">{t("saveFailed")}</span> : null}
		</div>
	);
}

function Hide({ isHidden, onChange }: { readonly isHidden: boolean; readonly onChange: (isHidden: boolean) => void }) {
	const { t } = useMessages(messages);
	const id = useId();
	return (
		<div className={styles.hide}>
			<Switch.Root aria-labelledby={id} checked={isHidden} onCheckedChange={onChange}>
				<Switch.Thumb />
			</Switch.Root>
			<span id={id}>{t("hide")}</span>
		</div>
	);
}

/** A list to choose from. `isLabelled`: its name stands before it, because its values do not say what they are. */
function Choice<Id extends string>({
	choices,
	value,
	label,
	mark,
	isLabelled = false,
	onChoose,
}: {
	readonly choices: readonly { readonly id: Id; readonly name: string }[];
	readonly value: Id;
	readonly label: string;
	readonly mark: string;
	readonly isLabelled?: boolean;
	readonly onChoose: (id: Id) => void;
}) {
	const name = choices.find(({ id }) => id === value)?.name ?? "–";
	const list = (
		<Dropdown.Root<Id>
			onValueChange={(next) => {
				if (next !== null && next !== value) onChoose(next);
			}}
			value={value}
		>
			<Dropdown.Trigger aria-label={`${label}: ${name}`} className={styles.choice} data-diagram-choice={mark}>
				<Dropdown.Value>{name}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner align="start" sideOffset={4}>
					<Dropdown.Popup>
						<Dropdown.List>
							{choices.map((one) => (
								<Dropdown.Item key={one.id} value={one.id}>
									<Dropdown.ItemText>{one.name}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
	if (!isLabelled) return list;
	return (
		<div className={styles.labelled}>
			<span aria-hidden="true">{label}</span>
			{list}
		</div>
	);
}

/** Why the example shows, with the way to Architecture when this Pi has it. */
function Note({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	const path = useArchitecturePath();
	const linkHref = useLinkHref();
	return (
		<div className={styles.note} data-diagram-note="">
			<span>{text}</span>
			{path === undefined ? null : (
				<ButtonLink hierarchy="secondary" href={linkHref(path)}>
					{t("openArchitecture")}
				</ButtonLink>
			)}
		</div>
	);
}

function Empty({ text }: { readonly text: string }) {
	return (
		<EmptyState.Root>
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{text}</EmptyState.Title>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
