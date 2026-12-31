// The drawing on the page: the same tree that the export writes, as elements of React, with the presses on clusters and
// hosts.

import {
	createElement,
	type KeyboardEvent,
	type ReactNode,
	useEffect,
	useMemo,
	useState,
	useSyncExternalStore,
} from "react";
import styles from "./diagram.module.css";
import type { Drawn, Measure } from "./draw.ts";
import type { Subject } from "./layout.ts";
import type { Theme } from "./look.ts";

type Press = { readonly onGo: (subject: Subject) => void; readonly nameOf: (name: string) => string };

/** The drawing `drawn`. `near`: the cluster that the person came for. */
export function Diagram({
	drawn,
	label,
	near,
	onGo,
	nameOf,
	isFull,
}: Press & {
	readonly drawn: Drawn;
	readonly label: string;
	readonly near: string | undefined;
	readonly isFull: boolean;
}) {
	return useMemo(() => {
		const { children, attrs } = drawn;
		return (
			// biome-ignore lint/a11y/useSemanticElements: a drawing with buttons in it has no element of its own
			<svg
				aria-label={label}
				className={styles.drawing}
				data-diagram=""
				data-full={isFull ? "" : undefined}
				height={attrs.height}
				role="group"
				viewBox={String(attrs.viewBox)}
				width={attrs.width}
			>
				{children.map((child, at) => elementOf(child, at, { onGo, nameOf, near }))}
			</svg>
		);
	}, [drawn, label, near, onGo, nameOf, isFull]);
}

function elementOf(
	drawn: Drawn | string,
	key: number,
	press: Press & { readonly near: string | undefined },
): ReactNode {
	if (typeof drawn === "string") return drawn;
	const { tag, attrs, children, go } = drawn;
	const props: Record<string, unknown> = { key };
	for (const [name, value] of Object.entries(attrs))
		props[name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
	if (go !== undefined) {
		const open = () => press.onGo(go.subject);
		Object.assign(props, {
			"aria-label": press.nameOf(go.name),
			className: styles.press,
			"data-diagram-go": go.subject.kind,
			"data-near": go.subject.kind === "cluster" && go.subject.id === press.near ? "" : undefined,
			onClick: open,
			onKeyDown: (event: KeyboardEvent) => {
				if (event.key !== "Enter" && event.key !== " ") return;
				event.preventDefault();
				open();
			},
			role: "button",
			tabIndex: 0,
		});
	}
	return createElement(tag, props, ...children.map((child, at) => elementOf(child, at, press)));
}

const SAMPLES = ["400 16px 'Niphra Sans'", "650 16px 'Niphra Sans'", "400 12px 'Niphra Mono'"];

/** The width of a text in the page's typefaces; another function once they are loaded, so that it is drawn again. */
export function useMeasure(): Measure {
	const [isLoaded, setLoaded] = useState(false);
	useEffect(() => {
		let isCurrent = true;
		void Promise.allSettled(SAMPLES.map((font) => document.fonts.load(font))).then(() => {
			if (isCurrent) setLoaded(true);
		});
		return () => {
			isCurrent = false;
		};
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a loaded typeface gives other widths
	return useMemo(() => {
		const pen = document.createElement("canvas").getContext("2d")!;
		return (text, font) => {
			pen.font = font;
			return pen.measureText(text).width;
		};
	}, [isLoaded]);
}

const DARK = "(prefers-color-scheme: dark)";
const NARROW = "(max-width: 639px)";

/** The theme of the page: Pi's own setting, else that of the device. */
export function useTheme(): Theme {
	return useSyncExternalStore(
		(changed) => {
			const watcher = new MutationObserver(changed);
			watcher.observe(document.documentElement, { attributeFilter: ["data-color-scheme"] });
			const stop = watching(DARK)(changed);
			return () => {
				watcher.disconnect();
				stop();
			};
		},
		() => {
			const scheme = document.documentElement.dataset.colorScheme;
			return scheme === "dark" || (scheme !== "light" && matchMedia(DARK).matches) ? "dark" : "light";
		},
	);
}

const watching = (query: string) => (changed: () => void) => {
	const media = matchMedia(query);
	media.addEventListener("change", changed);
	return () => media.removeEventListener("change", changed);
};

const watchNarrow = watching(NARROW);

/** Whether the screen is that of a phone. */
export function useNarrow(): boolean {
	return useSyncExternalStore(watchNarrow, () => matchMedia(NARROW).matches);
}
