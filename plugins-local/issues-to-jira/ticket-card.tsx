// The ticket card: compact, only the parts that have a value, and each part an own look by what it is. While a person
// edits, each part is a button, and those without a value say that they are missing. The marks are Pi Roam's own.

import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import { Chip } from "@earendil-works/elanor-react";
import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	BoltIcon,
	CalendarMonthIcon,
	CheckIcon,
	ErrorIcon,
	LayersIcon,
	MenuBookIcon,
	MenuIcon,
	PersonIcon,
	SubdirectoryArrowRightIcon,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import type { PartKind, TicketPart } from "./contract.ts";
import type { TicketCardProps, TicketEditing } from "./contract.web.ts";
import { messages } from "./messages.ts";
import styles from "./ticket-card.module.css";

/** The longest description that shows whole at once, in characters and lines. */
const SHORT = 240;
const SHORT_LINES = 4;

/** The card. */
export function TicketCardView({ ticket, editing }: TicketCardProps) {
	const { t } = useMessages(messages);
	const { key, url, type, summary, status } = ticket;
	const parts = editing === undefined ? ticket.parts.filter(({ values }) => values.length > 0) : ticket.parts;
	const texts = parts.filter(({ kind }) => kind === "text");
	const facts = parts.filter(({ kind }) => kind !== "text");
	const name = key ?? t("draft");
	return (
		<article aria-label={`${name}: ${summary}`} className={styles.card} data-ticket-card={key ?? ""}>
			<header className={styles.head}>
				<span aria-hidden="true" className={styles.mark} data-type={typeLook(type)}>
					{TYPE_ICONS[typeLook(type)]}
				</span>
				<span className={styles.type}>{type}</span>
				{key !== null && url !== null && /^https?:\/\//i.test(url) ? (
					<a className={styles.key} href={url} rel="noreferrer noopener" target="_blank">
						{key}
					</a>
				) : (
					<span className={key === null ? styles.draft : styles.key}>{name}</span>
				)}
				{status === "" ? null : (
					<Chip.Root className={styles.status} density="compact" variant="soft">
						<Chip.Label>{status}</Chip.Label>
					</Chip.Root>
				)}
			</header>
			<Part editing={editing} id="summary" label={t("summary")}>
				{summary === "" ? (
					editing === undefined ? null : (
						<span className={styles.missing}>{t("missing")}</span>
					)
				) : (
					<span className={styles.summary}>{summary}</span>
				)}
			</Part>
			{texts.map((part) => (
				<Part editing={editing} id={part.id} key={part.id} label={part.label}>
					<LongText part={part} />
				</Part>
			))}
			{facts.length === 0 ? null : (
				<div className={styles.facts}>
					{facts.map((part) => (
						<Part editing={editing} id={part.id} key={part.id} label={part.label}>
							<Fact part={part} />
						</Part>
					))}
				</div>
			)}
		</article>
	);
}

/** A part as it stands; while the card is edited a button that opens it, or its editor, and what is wrong with it. */
function Part({
	editing,
	id,
	label,
	children,
}: {
	readonly editing: TicketEditing | undefined;
	readonly id: string;
	readonly label: string;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	if (editing === undefined) return children;
	const problem = editing.problems.get(id);
	const open = editing.open?.part === id ? editing.open : null;
	return (
		<div className={styles.part} data-open={open === null ? undefined : ""} data-ticket-part={id}>
			{open === null ? (
				<div className={styles.pressed}>
					{children}
					{/* Over the part, not around it: a description has links and a button of its own. */}
					<button
						aria-label={t("edit", label)}
						className={styles.press}
						onClick={() => editing.onOpen(id)}
						title={t("edit", label)}
						type="button"
					/>
				</div>
			) : (
				open.editor
			)}
			{problem === undefined ? null : (
				<span className={styles.problem} data-ticket-problem="">
					{problem}
				</span>
			)}
		</div>
	);
}

function LongText({ part: { values, label } }: { readonly part: TicketPart }) {
	const { t } = useMessages(messages);
	const [whole, setWhole] = useState(false);
	const text = values.join("\n\n");
	if (text === "") return <Missing label={label} />;
	const long = text.length > SHORT || text.split("\n").length > SHORT_LINES;
	return (
		<div className={styles.long}>
			<div className={styles.text} data-fold={long && !whole ? "" : undefined}>
				{/* A picture would load from a host that the writer of the issue chose. */}
				<Markdown components={imageLinks} text={text} />
			</div>
			{long ? (
				<button aria-expanded={whole} className={styles.unfold} onClick={() => setWhole(!whole)} type="button">
					{whole ? t("fold") : t("unfold")}
				</button>
			) : null}
		</div>
	);
}

function Fact({ part: { kind, label, values } }: { readonly part: TicketPart }) {
	const { t } = useMessages(messages);
	if (values.length === 0) return <Missing label={label} />;
	if (kind === "labels")
		return (
			<span className={styles.fact} title={label}>
				{values.map((value) => (
					<Chip.Root density="compact" key={value} variant="outline">
						<Chip.Label>{value}</Chip.Label>
					</Chip.Root>
				))}
			</span>
		);
	const level = kind === "priority" ? priorityLevel(values[0]!) : undefined;
	const icon = level === undefined ? PART_ICONS[kind] : PRIORITY_ICONS[level];
	const priority = level === "high" ? "high" : undefined;
	const text = kind === "date" ? values.map((day) => t("day", day)) : values;
	return (
		<span className={styles.fact} data-part={kind} data-priority={priority} title={label}>
			{icon === null ? null : (
				<span aria-hidden="true" className={styles.icon}>
					{icon}
				</span>
			)}
			{/* A mark of its own says what these are; the others need their name. */}
			<span className={kind === "other" || kind === "date" || kind === "points" ? styles.name : styles.hidden}>
				{label}
			</span>
			<span className={kind === "points" ? styles.points : undefined}>{text.join(", ")}</span>
		</span>
	);
}

function Missing({ label }: { readonly label: string }) {
	const { t } = useMessages(messages);
	return (
		<span className={styles.fact}>
			<span className={styles.name}>{label}</span>
			<span className={styles.missing}>{t("missing")}</span>
		</span>
	);
}

type TypeLook = "bug" | "story" | "task" | "epic" | "other";

/** The look of a type by its name, as each site names its own. */
function typeLook(type: string): TypeLook {
	const name = type.toLowerCase();
	if (/bug|defect|incident|fehler/.test(name)) return "bug";
	if (/story|feature|improvement/.test(name)) return "story";
	if (/epic|initiative/.test(name)) return "epic";
	return /task|chore/.test(name) ? "task" : "other";
}

const TYPE_ICONS: Readonly<Record<TypeLook, ReactNode>> = {
	bug: <ErrorIcon />,
	story: <MenuBookIcon />,
	epic: <BoltIcon />,
	task: <CheckIcon />,
	other: <LayersIcon />,
};

const PART_ICONS: Readonly<Record<PartKind, ReactNode>> = {
	priority: null,
	person: <PersonIcon />,
	points: null,
	labels: null,
	date: <CalendarMonthIcon />,
	parent: <SubdirectoryArrowRightIcon />,
	text: null,
	other: null,
};

type PriorityLevel = "high" | "medium" | "low";

const PRIORITY_ICONS: Readonly<Record<PriorityLevel, ReactNode>> = {
	high: <ArrowUpwardIcon />,
	medium: <MenuIcon />,
	low: <ArrowDownwardIcon />,
};

/** Priority tier by the names that most sites have: drives both the arrow icon and emphasis. */
function priorityLevel(name: string): PriorityLevel {
	if (/high|blocker|critical|major|urgent/i.test(name)) return "high";
	return /low|minor|trivial/i.test(name) ? "low" : "medium";
}
