// The Prompt Builder below the list of the page: the request of the person, the chosen prompts in their order, and one text
// of both. Each way out gets this same text, and only a press takes one.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CloseIcon,
	ExpandLessIcon,
	ExpandMoreIcon,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import { useId, useRef, useState } from "react";
import styles from "./builder.module.css";
import type { BoxOfChat, PutSaid } from "./chat-contract.ts";
import { FindPart } from "./find-part.tsx";
import finder from "./finder.module.css";
import { GoesWell } from "./goes-well.tsx";
import { BuilderFold, Reasons, Request } from "./hold.ts";
import { type Entry, shortName } from "./library.ts";
import { messages } from "./messages.ts";
import { PutButton } from "./put-button.tsx";
import { RefusedText } from "./refused-text.tsx";
import { SendPart, SentLine } from "./send-part.tsx";
import type { Copied } from "./use-copy.ts";

/** The part. `built`: the text as it leaves. */
export function Builder({
	chosen,
	selected,
	built,
	titleOf,
	isFoldedAtFirst,
	box,
	copied,
	put,
	isPutting,
	offered,
	onSelect,
	onCopy,
	onPut,
}: {
	readonly chosen: readonly Entry[];
	/** Their names, as the page keeps them. */
	readonly selected: readonly string[];
	readonly built: string;
	readonly titleOf: (name: string) => string;
	readonly isFoldedAtFirst: boolean;
	readonly box: BoxOfChat | undefined;
	/** The last copy, when it was of this text. */
	readonly copied: Copied | undefined;
	readonly put: { readonly said: PutSaid | undefined } | undefined;
	readonly isPutting: boolean;
	readonly offered: readonly Entry[];
	readonly onSelect: (names: readonly string[]) => void;
	readonly onCopy: () => void;
	readonly onPut: (box: BoxOfChat) => void;
}) {
	const { t } = useMessages(messages);
	const [request, setRequest] = usePageSlot(Request);
	const [reasons] = usePageSlot(Reasons);
	const [folded, setFolded] = usePageSlot(BuilderFold);
	const [isShown, setIsShown] = useState(false);
	const heading = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const isFolded = folded === "first" ? isFoldedAtFirst : folded === "folded";
	const isEmpty = built === "";
	const names = chosen.map(({ name }) => name);
	const move = (from: number, to: number) => {
		const next = names.toSpliced(from, 1);
		onSelect(next.toSpliced(to, 0, ...names.slice(from, from + 1)));
	};
	return (
		<section aria-labelledby={heading} className={styles.builder} data-prompts-builder={chosen.length} ref={tellSize}>
			<h2 className={styles.heading} id={heading}>
				<button
					aria-expanded={!isFolded}
					data-prompts-builder-fold=""
					onClick={() => setFolded(isFolded ? "open" : "folded")}
					type="button"
				>
					<span>{t("builder")}</span>
					<span className={styles.quiet}>{chosen.length === 0 ? null : t("selected", chosen.length)}</span>
					{isFolded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
				</button>
			</h2>
			{isFolded ? null : (
				<div className={styles.parts}>
					<textarea
						aria-label={t("request")}
						className={styles.request}
						data-prompts-request=""
						onChange={({ target }) => setRequest(target.value)}
						placeholder={t("requestHint")}
						ref={field}
						rows={3}
						value={request}
					/>
					<FindPart onSelect={onSelect} request={request} selected={selected} titleOf={titleOf} />
					{chosen.length === 0 ? null : (
						<ol className={styles.chosen}>
							{chosen.map(({ name, title }, at) => (
								<li data-prompts-chosen={name} key={name}>
									<span className={styles.number}>{at + 1}</span>
									<span className={styles.what}>
										<span>{shortName(title)}</span>
										{reasons[name] === undefined ? null : (
											<span className={styles.quiet} data-prompts-reason="">
												{reasons[name]}
											</span>
										)}
									</span>
									<IconButton
										aria-label={t("moveUp", shortName(title))}
										data-prompts-up=""
										density="compact"
										disabled={at === 0}
										focusableWhenDisabled
										hierarchy="tertiary"
										onClick={() => move(at, at - 1)}
									>
										<ArrowUpwardIcon />
									</IconButton>
									<IconButton
										aria-label={t("moveDown", shortName(title))}
										data-prompts-down=""
										density="compact"
										disabled={at === chosen.length - 1}
										focusableWhenDisabled
										hierarchy="tertiary"
										onClick={() => move(at, at + 1)}
									>
										<ArrowDownwardIcon />
									</IconButton>
									<IconButton
										aria-label={t("removeName", shortName(title))}
										data-prompts-remove=""
										density="compact"
										hierarchy="tertiary"
										onClick={() => {
											onSelect(names.toSpliced(at, 1));
											// This button goes.
											field.current?.focus({ preventScroll: true });
										}}
									>
										<CloseIcon />
									</IconButton>
								</li>
							))}
						</ol>
					)}
					<GoesWell
						offered={offered}
						onAdd={(name) => {
							onSelect([...names, name]);
							field.current?.focus({ preventScroll: true });
						}}
					/>
					{copied?.kind === "refused" ? <RefusedText refusal={copied} /> : null}
					{isShown && !isEmpty ? (
						<div className={styles.seen} ref={intoView}>
							<textarea
								aria-label={t("seen")}
								className={styles.text}
								data-prompts-built=""
								readOnly
								value={built}
							/>
							<p className={styles.quiet}>
								{t("size", { characters: built.length, kilobytes: kilobytesOf(built) })}
							</p>
						</div>
					) : null}
				</div>
			)}
			<div className={finder.acts} hidden={isFolded && isEmpty}>
				{isFolded ? null : (
					<Button
						aria-expanded={isShown && !isEmpty}
						data-prompts-see=""
						density="compact"
						disabled={isEmpty}
						focusableWhenDisabled
						hierarchy="secondary"
						onClick={() => setIsShown(!isShown)}
					>
						{t(isShown && !isEmpty ? "hideText" : "seeText")}
					</Button>
				)}
				<Button
					data-prompts-copy-together=""
					density="compact"
					disabled={isEmpty}
					focusableWhenDisabled
					hierarchy="secondary"
					onClick={() => {
						// A refusal shows the text in the open part.
						if (isFolded) setFolded("open");
						onCopy();
					}}
				>
					{copied?.kind === "done" ? t("copied") : t("copy")}
				</Button>
				{box === undefined || isEmpty ? null : (
					<PutButton
						chat={box.chat}
						isPutting={isPutting}
						marker="together"
						name={t("putBuilt", box.chat)}
						onPut={() => onPut(box)}
						place="page"
					/>
				)}
				{isFolded || isEmpty ? null : <SendPart text={built} />}
				{chosen.length === 0 ? null : (
					<Button
						aria-label={t("clearSelectionName")}
						data-prompts-clear-selection=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => {
							onSelect([]);
							field.current?.focus({ preventScroll: true });
						}}
					>
						{t("clearSelection")}
					</Button>
				)}
			</div>
			<SentLine text={built} />
			{put === undefined ? null : (
				<p className={finder.said} data-prompts-said={put.said?.isIn}>
					{put.said?.words ?? t("asking")}
				</p>
			)}
		</section>
	);
}

/** Tells the list how much of the page the part covers, so that a row stops above it. Its height changes all the time. */
const tellSize = (element: HTMLElement | null) => {
	if (element === null) return;
	const size = new ResizeObserver(() =>
		element.parentElement?.style.setProperty("--prompts-builder-size", `${element.offsetHeight}px`),
	);
	size.observe(element);
	return () => size.disconnect();
};

/** Scrolls the open part to the text, which can begin below its edge. */
const intoView = (element: HTMLElement | null) => element?.scrollIntoView({ block: "nearest" });

/** The size of `text` in KB, with one place after the point. */
const kilobytesOf = (text: string) => (new TextEncoder().encode(text).length / 1024).toFixed(1);
