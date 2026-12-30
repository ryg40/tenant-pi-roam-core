// One picture of a message: small, and large after a press. Its bytes are read when it comes near the window and let go
// when it is far again, so a long chat with many pictures holds only a few.

import { Button, ImageViewer, type ImageViewerItem } from "@earendil-works/elanor-react";
import { isChordError } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState } from "react";
import { messages } from "./messages.ts";
import { HcImages } from "./own.ts";
import styles from "./picture.module.css";

type Loaded = { readonly src: string; readonly width: number; readonly height: number };

/** The picture at `path`. `onRead` hears whether it can be shown. `noteId`: the `id` of its `PictureNote`. */
export function Picture({
	path,
	noteId,
	onRead,
}: {
	readonly path: string;
	readonly noteId?: string;
	readonly onRead?: (shown: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const held = useHeld(HcImages, {}, []);
	const images = held.kind === "ready" ? held.held : undefined;
	const action = useAction(images);
	const frame = useRef<HTMLDivElement>(null);
	const [near, setNear] = useState(false);
	/** `failed`: it cannot be shown. `unread`: the read did not get through, and the picture can still be there. */
	const [loaded, setLoaded] = useState<Loaded | "failed" | "unread">();
	/** Counts the presses of "Read again". */
	const [attempt, setAttempt] = useState(0);
	const sheet = useSheet();
	const name = useId();
	const large = sheet.isOpen(name);
	useEffect(() => {
		const watch = new IntersectionObserver(([entry]) => setNear(entry?.isIntersecting === true), {
			rootMargin: "100%",
		});
		if (frame.current !== null) watch.observe(frame.current);
		return () => watch.disconnect();
	}, []);
	const read = useEffectEvent(async (gone: AbortSignal) => {
		if (images === undefined) return;
		const answer = await action.overlap((ctx) =>
			images.plain.read({ path }, ctx).catch((error: unknown) => {
				if (isChordError(error) && error.code === "invalid") return undefined;
				throw error;
			}),
		);
		if (gone.aborted) return;
		const picture = answer.kind === "failed" || answer.value === undefined ? undefined : await decoded(answer.value);
		if (picture !== undefined) {
			if (gone.aborted) return URL.revokeObjectURL(picture.src);
			gone.addEventListener("abort", () => URL.revokeObjectURL(picture.src), { once: true });
		}
		if (gone.aborted) return;
		setLoaded(picture ?? (answer.kind === "failed" ? "unread" : "failed"));
		onRead?.(picture !== undefined);
	});
	const wanted = (near || large) && images !== undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: another path is another picture, and a press reads again
	useEffect(() => {
		if (!wanted) return;
		const gone = new AbortController();
		void read(gone.signal);
		return () => {
			gone.abort();
			setLoaded(undefined);
		};
	}, [wanted, path, attempt]);
	const [handle] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const pictures = useMemo(() => (typeof loaded !== "object" ? [] : [{ ...loaded, alt: t("image") }]), [loaded, t]);
	const [picture] = pictures;
	return (
		<div
			className={styles.frame}
			data-hc-picture={typeof loaded === "object" ? "shown" : (loaded ?? "loading")}
			ref={frame}
		>
			{loaded === "unread" ? (
				<div>
					<p>{t("imageUnread")}</p>
					<Button density="compact" hierarchy="tertiary" onClick={() => setAttempt((before) => before + 1)}>
						{t("again")}
					</Button>
				</div>
			) : picture === undefined ? (
				<p>{t(loaded === "failed" ? "noImage" : "imageLoading")}</p>
			) : (
				<ImageViewer.Trigger
					aria-describedby={noteId}
					aria-label={t("showImage")}
					className={styles.open}
					handle={handle}
					index={0}
					pictures={pictures}
				>
					<img alt={t("image")} src={picture.src} />
				</ImageViewer.Trigger>
			)}
			<ImageViewer.Root
				handle={handle}
				onOpenChange={(next) => (next ? sheet.open(name) : sheet.close())}
				open={large}
			>
				<ImageViewer.Popup data-hc-large="" label={() => t("image")} zoom={{}}>
					<ImageViewer.Picture />
					<ImageViewer.Close aria-label={t("dismiss")} />
				</ImageViewer.Popup>
			</ImageViewer.Root>
		</div>
	);
}

/** What goes to the agent about the picture beside it. A screen reader reads it with the picture (`noteId`). */
export function PictureNote({ id, note }: { readonly id: string; readonly note: string | undefined }) {
	return note === undefined ? null : (
		<p className={styles.note} data-hc-picture-note="" id={id}>
			{note}
		</p>
	);
}

/** The bytes as a picture with its size; `undefined` when the browser cannot show them. */
async function decoded({ type, bytes }: { readonly type: string; readonly bytes: Uint8Array }) {
	const src = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
	const image = new Image();
	image.src = src;
	try {
		await image.decode();
	} catch {
		URL.revokeObjectURL(src);
		return undefined;
	}
	return { src, width: image.naturalWidth, height: image.naturalHeight };
}
