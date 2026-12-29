// One shared view for typed answers that the agent did not take (not sent or unknown outcome): used on inbox rows, in
// the missing-terminals group, in the thread foot, and inside `LeftNotice`. Words stay visible with "Copy" and "Drop it"
// until the owner acts; answers on their way never show here.

import { useHost, useMessages, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { createContext } from "react";
import { CopyButton } from "./copy-button.tsx";
import notice from "./foot.module.css";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import type { Outcome, Request } from "./own.ts";
import { AnswerSlot, clearAnswer, dropPick, PickAddressesSlot, PicksSlot, type TypedPart, unsentOf } from "./picks.ts";
import { answerText } from "./request-card.tsx";
import styles from "./unsent-answers.module.css";

const NO_ACTIVE: readonly { readonly key: string; readonly request: Request }[] = [];

/** True while the surrounding start-address notice renders kept answers for the open thread, so the foot skips them. */
export const UnsentInNotice = createContext(false);

/** One block of kept typed text (prose, with each answer below its own question) with Copy and optional Drop it. */
export function UnsentBlock({
	label,
	parts,
	kind,
	onDrop,
}: {
	readonly label?: string;
	readonly parts: readonly TypedPart[];
	readonly kind?: "unsent" | "unconfirmed";
	readonly onDrop?: () => void;
}) {
	const { t } = useMessages(messages);
	const copyValue = parts.map(({ text }) => text).join("\n\n");
	return (
		<div className={styles.box} data-hc-unsent={kind ?? ""}>
			{label === undefined ? null : <p className={styles.label}>{label}</p>}
			{parts.map(({ question, text }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: order follows the request's fixed questions
				<div className={styles.part} key={index}>
					{question === "" ? null : <p className={styles.question}>{question}</p>}
					{/* biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller must take the keyboard */}
					<div className={styles.words} data-hc-unsent-words="" tabIndex={0}>
						{text}
					</div>
				</div>
			))}
			<div className={styles.actions}>
				<CopyButton dataCopy label={t("copyText")} value={copyValue} />
				{onDrop === undefined ? null : (
					<button
						className={look.button}
						data-hc-unsent-drop=""
						onClick={({ currentTarget }) => {
							currentTarget
								.closest<HTMLElement>("[data-hc-inbox-stage], [data-hc-thread], [data-hc-start]")
								?.focus();
							onDrop();
						}}
						type="button"
					>
						{t("drop")}
					</button>
				)}
			</div>
		</div>
	);
}

/** Kept typed answers of `address` whose question is gone, replaced, or not open with a typed field. */
export function UnsentAnswers({
	address,
	active = NO_ACTIVE,
	withAddress = false,
}: {
	readonly address: string;
	readonly active?: readonly { readonly key: string; readonly request: Request }[];
	readonly withAddress?: boolean;
}) {
	const host = useHost();
	const { t } = useMessages(messages);
	const [picks] = usePageSlot(PicksSlot, address);
	const [last] = usePageSlot(AnswerSlot, address);
	const items = unsentOf(picks, active, last);
	if (items.length === 0) return null;
	return (
		<>
			{items.map(({ key, kind, parts }) => {
				const label =
					kind === "unconfirmed"
						? withAddress
							? t("answerNotKnownFor", address)
							: t("answerNotKnown")
						: withAddress
							? t("answerNotSentFor", address)
							: t("answerNotSent");
				return (
					<UnsentBlock
						key={`${key}\0${kind}`}
						kind={kind}
						label={label}
						onDrop={() => dropPick(host, address, key, kind)}
						parts={parts}
					/>
				);
			})}
		</>
	);
}

/** Line for a failed or unknown answer whose request is gone or whose terminal left the list, with "Close". */
export function AnswerNotice({
	address,
	outcome,
	onClose,
	className,
}: {
	readonly address?: string;
	readonly outcome: Outcome;
	readonly onClose: () => void;
	readonly className?: string;
}) {
	const { t } = useMessages(messages);
	const text = answerText(outcome, t);
	return (
		<output
			className={className ?? `${notice.status} ${styles.notice}`}
			data-hc-answer={outcome.result}
			data-tone="warn"
		>
			{address === undefined ? t("lastAnswer", text) : t("lastAnswerFor", address, text)}{" "}
			<button className={look.button} onClick={onClose} type="button">
				{t("dismiss")}
			</button>
		</output>
	);
}

/** Small group on the inbox stage for terminals not in `shownAddresses` with kept typed answers or an unclosed failure. */
export function MissingAnswers({ shownAddresses }: { readonly shownAddresses: ReadonlySet<string> }) {
	const { t } = useMessages(messages);
	const [addresses] = usePageSlot(PickAddressesSlot);
	const missing = addresses.filter(
		({ address, visible, answer }) => (visible || answer === "notice") && !shownAddresses.has(address),
	);
	if (missing.length === 0) return null;
	return (
		<section aria-label={t("unsentAnswers")} className={styles.missing} data-hc-missing-answers="">
			<h2 className={styles.missingHead}>{t("unsentAnswers")}</h2>
			<div className={styles.missingList}>
				{missing.map(({ address }) => (
					<MissingItem address={address} key={address} />
				))}
			</div>
		</section>
	);
}

function MissingItem({ address }: { readonly address: string }) {
	const host = useHost();
	const [last] = usePageSlot(AnswerSlot, address);
	const outcome = last?.outcome ?? undefined;
	return (
		<>
			{outcome !== undefined && outcome.result !== "accepted" ? (
				<AnswerNotice address={address} onClose={() => clearAnswer(host, address)} outcome={outcome} />
			) : null}
			<UnsentAnswers address={address} withAddress />
		</>
	);
}
