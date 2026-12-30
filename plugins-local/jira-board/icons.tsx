// The page's own marks: simple drawings on a grid of 16 that take the colour of the text around them.

import type { TypeMark } from "./own.ts";

/** The mark of the page: a board with three columns. */
export function BoardIcon() {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			height="1em"
			stroke="currentColor"
			strokeWidth="1.5"
			viewBox="0 0 16 16"
			width="1em"
		>
			<path d="M2 2.5h3.2v11H2zM6.4 2.5h3.2v7.5H6.4zM10.8 2.5H14v4.5h-3.2z" strokeLinejoin="round" />
		</svg>
	);
}

const TYPES: Readonly<Record<TypeMark, string>> = {
	epic: "M9 1.8 3.2 9h4L6.6 14.2 12.8 7h-4z",
	feature: "M8 1.8l1.7 4.1 4.5.4-3.4 2.9 1 4.4L8 11.3l-3.8 2.3 1-4.4L1.8 6.3l4.5-.4z",
	story: "M4 2.2h8v11.6L8 10.6l-4 3.2z",
	task: "M3 8.4l3.4 3.4L13 4.6",
	bug: "M8 4.2a3.4 3.4 0 0 1 3.4 3.4v2.2a3.4 3.4 0 0 1-6.8 0V7.6A3.4 3.4 0 0 1 8 4.2zM8 4.2v9M4.6 8.6H2M14 8.6h-2.6M5.4 5.2 3.4 3.2M10.6 5.2l2-2M5.2 11.6l-2 1.8M10.8 11.6l2 1.8",
	subtask: "M2.5 2.5h6v6h-6zM8.5 7.5h5v6h-6v-5",
	other: "M8 2.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z",
};

/** The mark of a ticket type. Its name stands beside it or in the label of the control around it. */
export function TypeIcon({ mark }: { readonly mark: TypeMark }) {
	return (
		<svg
			aria-hidden="true"
			data-type={mark}
			fill="none"
			height="1em"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.9"
			viewBox="0 0 16 16"
			width="1em"
		>
			<path d={TYPES[mark]} />
		</svg>
	);
}

/** A flag mark for a blocked or flagged card. */
export function FlagIcon() {
	return (
		<svg aria-hidden="true" fill="currentColor" height="1em" viewBox="0 0 16 16" width="1em">
			<path d="M3 2h1.4v12H3V2zm1.4.6h7.6l-1.9 3.1L12 8.8H4.4V2.6z" />
		</svg>
	);
}
