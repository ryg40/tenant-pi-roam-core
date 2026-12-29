// The SVG icons of servr's Commandr pages (`app/src/lib/chat/Sprite.svelte`). Rendered inline so two chats on one page
// never collide on `<symbol id>`.

import styles from "./sprite.module.css";

/** The icon names from servr's sprite sheet. */
export type IconName =
	| "sprig"
	| "back"
	| "again"
	| "arc"
	| "term"
	| "chev"
	| "think"
	| "file"
	| "edit"
	| "tool"
	| "up"
	| "folder"
	| "q"
	| "fold"
	| "menu"
	| "close"
	| "copy"
	| "clock"
	| "wait"
	| "idle"
	| "err"
	| "find";

/** One icon sized for its place (`small`, `send`, or default 16px). */
export function Icon({
	name,
	size,
	className,
}: {
	readonly name: IconName;
	readonly size?: "small" | "send";
	readonly className?: string;
}) {
	const extra = name === "sprig" ? styles.sprig : name === "arc" ? styles.arc : name === "q" ? styles.q : "";
	const sizing = size === undefined ? "" : styles[size];
	const classes = [styles.icon, sizing, extra, className ?? ""].filter(Boolean).join(" ");
	return (
		<svg aria-hidden="true" className={classes} viewBox="0 0 24 24">
			{glyph(name)}
		</svg>
	);
}

function glyph(name: IconName) {
	switch (name) {
		case "sprig":
			return (
				<>
					<path d="M12 22.5V8" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.6" />
					<g fill="currentColor">
						<ellipse cx="12" cy="3.6" rx="2" ry="2.6" />
						<ellipse cx="8.6" cy="7.4" rx="1.9" ry="2.7" transform="rotate(-32 8.6 7.4)" />
						<ellipse cx="15.4" cy="7.4" rx="1.9" ry="2.7" transform="rotate(32 15.4 7.4)" />
						<ellipse cx="8.2" cy="12.4" rx="1.9" ry="2.7" transform="rotate(-38 8.2 12.4)" />
						<ellipse cx="15.8" cy="12.4" rx="1.9" ry="2.7" transform="rotate(38 15.8 12.4)" />
						<ellipse cx="8.6" cy="17.2" rx="1.6" ry="2.3" transform="rotate(-44 8.6 17.2)" />
						<ellipse cx="15.4" cy="17.2" rx="1.6" ry="2.3" transform="rotate(44 15.4 17.2)" />
					</g>
				</>
			);
		case "back":
			return <path d="M15 18l-6-6 6-6" />;
		case "again":
			return <path d="M20 12a8 8 0 1 1-2.6-5.9M20 3v4.5h-4.5" />;
		case "arc":
			return <path d="M12 3a9 9 0 1 1-8.2 5.3" />;
		case "term":
			return <path d="M5 7l5 5-5 5M12.5 17H19" />;
		case "chev":
			return <path d="M9 6l6 6-6 6" />;
		case "think":
			return (
				<path d="M9.5 18.5h5M10.5 21h3M12 3a6.2 6.2 0 0 0-3.8 11.1c.8.7 1.3 1.4 1.3 2.4h5c0-1 .5-1.7 1.3-2.4A6.2 6.2 0 0 0 12 3z" />
			);
		case "file":
			return <path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" />;
		case "edit":
			return <path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5" />;
		case "tool":
			return <path d="M13 9l-9 9 2.5 2.5 9-9M10 6.5L14 3l7 7-3.5 3.5z" />;
		case "up":
			return <path d="M12 19V5M6 11l6-6 6 6" />;
		case "folder":
			return <path d="M3.5 6.5h6l2 2.5h9v10h-17z" />;
		case "q":
			return (
				<>
					<path
						d="M8.6 9a3.4 3.4 0 1 1 4.9 3.1c-1 .5-1.5 1.2-1.5 2.3"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeWidth="2.6"
					/>
					<circle cx="12" cy="18.3" fill="currentColor" r="1.5" stroke="none" />
				</>
			);
		case "fold":
			return (
				<>
					<rect height="16" rx="3" width="18" x="3" y="4" />
					<path d="M10 4v16" />
				</>
			);
		case "menu":
			return <path d="M4 6h16M4 12h16M4 18h16" />;
		case "close":
			return <path d="M6 6l12 12M6 18L18 6" />;
		case "copy":
			return (
				<>
					<rect height="13" rx="2" width="12" x="8" y="8" />
					<path d="M15 5v-.5A1.5 1.5 0 0 0 13.5 3h-9A1.5 1.5 0 0 0 3 4.5v9A1.5 1.5 0 0 0 4.5 15H5" />
				</>
			);
		case "clock":
			return (
				<>
					<circle cx="12" cy="12" r="9" />
					<path d="M12 6v6l4 3" />
				</>
			);
		case "wait":
			return <path d="M12 3l9 9-9 9-9-9zM12 9v4m0 3v.1" />;
		case "idle":
			return <circle cx="12" cy="12" r="6" />;
		case "err":
			return <path d="M12 4l9 16H3zM12 10v4m0 3v.1" />;
		case "find":
			return (
				<>
					<circle cx="10" cy="10" r="6" />
					<path d="M15 15l5 5" />
				</>
			);
	}
}
