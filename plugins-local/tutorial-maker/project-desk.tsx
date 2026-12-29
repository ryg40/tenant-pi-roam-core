// One open project: the bar with what happens to the changes, the question when the disk has another version, and the
// editor in its frame below.

import { Button, ButtonLink } from "@earendil-works/elanor-react";
import { ArrowBackIcon, ErrorLine, useAction, useLinkHref, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { copyText } from "./copy-text.ts";
import { Drafts } from "./drafts.ts";
import { EditorDesk, type EditorWindow, type Facts, normal } from "./editor-desk.ts";
import { FRAME_URL } from "./frame-url.ts";
import { type HeldProject, makerPath, useOnline, usePerson } from "./hold.ts";
import { HOST_TYPES, sendHost } from "./host-file.ts";
import { messages, type Texts } from "./messages.ts";
import { orderOf } from "./order.ts";
import { type Disk, FILE_BYTES_MAX, type FileRow, PROJECT_BYTES_MAX, type Saved } from "./own.ts";
import styles from "./page.module.css";
import { ProjectSync, type SyncState, type Version } from "./project-sync.ts";
import { useAddresses } from "./use-addresses.ts";

/** The wait before the frame loads again when the editor is not in it. */
const FRAME_AGAIN_MS = 2_000;

/** A line under the bar about something that just happened, or about an order, with its whole text. */
type Note =
	| { readonly kind: "done" | "failed"; readonly text: string }
	| { readonly kind: "order"; readonly text: string; readonly order: string };

/** The project `name`. */
export function ProjectDesk({ held, name }: { readonly held: HeldProject; readonly name: string }) {
	const { t } = useMessages(messages);
	const person = usePerson();
	const online = useOnline();
	const linkHref = useLinkHref();
	const { overlap } = useAction(held);
	const { path, disk, files } = held.data;
	const addresses = useAddresses(held);
	const [frame, setFrame] = useState<EditorWindow>();
	const version = useMemo(() => (frame === undefined ? undefined : versionOf(frame, disk, t)), [frame, disk, t]);
	const desk = useRef<EditorDesk>(undefined);
	const sync = useRef<ProjectSync>(undefined);
	const [state, setState] = useState<SyncState>();
	const [facts, setFacts] = useState<Facts>();
	const [kept, setKept] = useState(true);
	const [note, setNote] = useState<Note>();

	/** The newest choice of a headshot: an older one that is still on its way does not count any more. */
	const chosen = useRef<File>(undefined);

	const chooseHeadshot = useEffectEvent(async (picture: File) => {
		setNote(undefined);
		chosen.current = picture;
		const before = desk.current?.host;
		const sent = await sendHost(picture, async (ending) => {
			const answer = await overlap((ctx) => held.plain.host({ ending }, ctx));
			return answer.kind === "done" ? answer.value : undefined;
		});
		const file = typeof sent === "string" ? undefined : sent.file;
		const answer =
			file === undefined ? undefined : await overlap((ctx) => held.plain.addresses({ files: [file] }, ctx));
		// Meanwhile there was another choice, or the project got another headshot or the drawn person.
		if (chosen.current !== picture || desk.current?.host !== before) return;
		if (file === undefined)
			return setNote({ kind: "failed", text: t(sent === "kind" ? "headshotKind" : "headshotFailed") });
		const url = answer?.kind === "done" ? answer.value[0]?.url : undefined;
		if (url !== undefined) desk.current?.setHost(file, url);
	});

	const save = useEffectEvent(async (expected: string | null, text: string): Promise<Saved | undefined> => {
		// The server takes no message that is larger, and would answer only that it is wrong.
		if (new Blob([text]).size > PROJECT_BYTES_MAX) return { kind: "refused", why: "too-large", detail: "" };
		const answer = await overlap((ctx) => held.plain.save({ expected, text }, ctx));
		return answer.kind === "done" ? answer.value : undefined;
	});

	const start = useEffectEvent(() => {
		if (desk.current !== undefined || frame === undefined || version === undefined || addresses === undefined) return;
		const drafts = new Drafts(person, name);
		const draft = drafts.take();
		const text = draft?.text ?? version.text;
		if (text === undefined || "fault" in normal(frame, text)) return;
		const opened = new EditorDesk(frame, text, addresses, {
			facts: (next) => setFacts((now) => (now?.shots === next.shots && now.seconds === next.seconds ? now : next)),
			added: (shots) => setNote({ kind: "done", text: t("added", shots.join(", ")) }),
			headshot: (picture) => void chooseHeadshot(picture),
		});
		const synced = new ProjectSync(
			{
				save,
				show: (next) => opened.show(next),
				keep: (next) => setKept(drafts.keep(next)),
				state: setState,
			},
			version,
			draft,
		);
		opened.connect(synced);
		opened.scheme(document.documentElement.dataset.colorScheme);
		desk.current = opened;
		sync.current = synced;
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: `start` reads them; they say when it can work.
	useEffect(() => start(), [frame, version, addresses]);
	useEffect(() => {
		if (version !== undefined) desk.current?.disk(version);
	}, [version]);
	useEffect(() => {
		if (addresses !== undefined) desk.current?.files(addresses);
	}, [addresses]);
	useEffect(() => {
		if (online) void sync.current?.flush();
	}, [online]);

	// What the person typed last goes into the storage of the browser and to the server when the page hides or closes.
	useLayoutEffect(() => {
		const leave = () => {
			desk.current?.finish();
			void sync.current?.flush();
		};
		const hide = () => document.visibilityState === "hidden" && leave();
		window.addEventListener("pagehide", leave);
		document.addEventListener("visibilitychange", hide);
		return () => {
			window.removeEventListener("pagehide", leave);
			document.removeEventListener("visibilitychange", hide);
			leave();
			desk.current?.end();
			// A headshot that is still on its way comes too late.
			desk.current = undefined;
			sync.current?.end();
		};
	}, []);
	useEffect(() => {
		if (kept) return;
		const ask = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", ask);
		return () => window.removeEventListener("beforeunload", ask);
	}, [kept]);
	useEffect(() => {
		const root = document.documentElement;
		const observer = new MutationObserver(() => desk.current?.scheme(root.dataset.colorScheme));
		observer.observe(root, { attributeFilter: ["data-color-scheme"] });
		return () => observer.disconnect();
	}, []);

	const copyOrder = async () => {
		if (desk.current === undefined) return;
		desk.current.finish();
		void sync.current?.flush();
		const { shot } = desk.current;
		const order = orderOf(
			path,
			shot,
			files.map(({ file }) => file),
		);
		const copied = await copyText(order);
		const text = copied ? t("ordered", shot.title, shot.again.trim() !== "") : t("orderByHand");
		// Always with its text: an order can hold words of the project that the editor does not show.
		setNote({ kind: "order", text, order });
	};

	const nothing =
		state === undefined && version !== undefined && version.text === undefined ? version.fault : undefined;
	return (
		<div className={styles.desk} data-tenant-page="window">
			<header className={styles.bar} data-tenant-card="">
				<ButtonLink hierarchy="tertiary" href={linkHref(makerPath())} iconStart={<ArrowBackIcon />}>
					{t("all")}
				</ButtonLink>
				<h1 className={styles.name} title={path}>
					{name}
				</h1>
				{facts === undefined ? null : (
					<span className={styles.quiet}>{t("facts", facts.shots, facts.seconds)}</span>
				)}
				<span className={styles.space} />
				{state === undefined ? null : <Status kept={kept} online={online} state={state} t={t} />}
				{state?.kind === "failed" && online ? (
					<Button hierarchy="secondary" onClick={() => void sync.current?.flush()}>
						{t("again")}
					</Button>
				) : null}
				<Headshot disabled={state === undefined} onChoose={(picture) => void chooseHeadshot(picture)} t={t} />
				<Button
					disabled={state === undefined}
					hierarchy="secondary"
					onClick={() => void copyOrder()}
					title={t("orderWhat")}
				>
					{t("order")}
				</Button>
			</header>
			{state?.kind === "conflict" ? (
				<section className={styles.question} data-tenant-card="" role="alert">
					<p>
						{state.fault === undefined
							? t("conflict")
							: t(state.unreadable ? "conflictUnreadable" : "conflictBroken", state.fault)}
					</p>
					{state.unreadable ? null : (
						<Button hierarchy="primary" onClick={() => void sync.current?.keepMine()}>
							{t("keepMine")}
						</Button>
					)}
					{state.fault === undefined ? (
						<Button hierarchy="secondary" onClick={() => sync.current?.takeDisk()}>
							{t("takeDisk")}
						</Button>
					) : null}
				</section>
			) : null}
			{note === undefined ? null : <NoteLine note={note} onClose={() => setNote(undefined)} t={t} />}
			<TooLarge files={files} t={t} />
			{nothing === undefined ? null : <ErrorLine text={t("nothing", nothing)} />}
			<iframe
				className={styles.frame}
				hidden={nothing !== undefined}
				onLoad={(event) => {
					const inside = event.currentTarget.contentWindow as EditorWindow | null;
					if (inside?.TutorialEditor !== undefined) setFrame(inside);
					// The server was just loading its plugins anew, and a file of the editor did not come.
					else setTimeout(() => inside?.location.reload(), FRAME_AGAIN_MS);
				}}
				src={FRAME_URL}
				title={t("editor")}
			/>
		</div>
	);
}

/** The version of the project that `disk` holds; `undefined`: not read yet. */
function versionOf(frame: EditorWindow, disk: Disk, t: Texts): Version | undefined {
	switch (disk.kind) {
		case "loading":
			return undefined;
		case "text":
			return { turn: disk.turn, stamp: disk.stamp, ...normal(frame, disk.text) };
		case "none": {
			if (disk.why === "gone") return { turn: disk.turn, stamp: null, fault: t("gone") };
			const faults = { "too-large": t("fileTooLarge"), "not-text": t("notText"), io: t("notOpen") };
			return { turn: disk.turn, stamp: null, fault: faults[disk.why], unreadable: true };
		}
	}
}

/** What happens to the changes, in one line. */
function Status({
	state,
	online,
	kept,
	t,
}: {
	readonly state: SyncState;
	readonly online: boolean;
	readonly kept: boolean;
	readonly t: Texts;
}) {
	const [tone, text] = statusOf(state, online, t);
	return (
		<output className={styles.status} data-tone={kept ? tone : "error"}>
			{kept ? text : t("notKept")}
		</output>
	);
}

function statusOf(state: SyncState, online: boolean, t: Texts): readonly ["quiet" | "warning" | "error", string] {
	if (state.kind === "saved") return ["quiet", t("saved")];
	if (state.kind === "broken") return ["warning", t("broken", state.fault ?? "")];
	// The question below says it.
	if (state.kind === "conflict") return ["quiet", ""];
	if (!online) return ["warning", t("offline")];
	if (state.kind === "saving") return ["quiet", t("saving")];
	switch (state.why) {
		case "lost":
			return ["warning", t("lost")];
		case "too-large":
			return ["error", t("tooLarge")];
		case "no-folder":
			return ["error", t("noFolder")];
		case "io":
			return ["error", t("io", state.detail)];
	}
}

function Headshot({
	disabled,
	onChoose,
	t,
}: {
	readonly disabled: boolean;
	readonly onChoose: (picture: File) => void;
	readonly t: Texts;
}) {
	const field = useRef<HTMLInputElement>(null);
	return (
		<>
			<input
				accept={HOST_TYPES}
				hidden
				onChange={(event) => {
					const picture = event.currentTarget.files?.[0];
					event.currentTarget.value = "";
					if (picture !== undefined) onChoose(picture);
				}}
				ref={field}
				type="file"
			/>
			<Button
				disabled={disabled}
				hierarchy="secondary"
				onClick={() => field.current?.click()}
				title={t("headshotWhat")}
			>
				{t("headshot")}
			</Button>
		</>
	);
}

function NoteLine({ note, onClose, t }: { readonly note: Note; readonly onClose: () => void; readonly t: Texts }) {
	return (
		<section aria-live="polite" className={styles.note} data-tenant-card="">
			{note.kind === "order" ? (
				<label className={styles.order}>
					{note.text}
					<textarea onFocus={(event) => event.currentTarget.select()} readOnly rows={8} value={note.order} />
				</label>
			) : (
				<p data-tone={note.kind === "failed" ? "error" : undefined}>{note.text}</p>
			)}
			<Button hierarchy="tertiary" onClick={onClose}>
				{t("close")}
			</Button>
		</section>
	);
}

function TooLarge({ files, t }: { readonly files: readonly FileRow[]; readonly t: Texts }) {
	const large = files.filter(({ size }) => size > FILE_BYTES_MAX);
	if (large.length === 0) return null;
	return <ErrorLine text={large.map(({ file }) => t("largeFile", file)).join(" ")} />;
}
