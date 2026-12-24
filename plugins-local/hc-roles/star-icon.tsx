// A star, empty or filled: Pi Roam gives plugins no icon of one.

/** The star. */
export function StarIcon({ filled }: { readonly filled: boolean }) {
	return (
		<svg aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
			<path
				d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"
				strokeLinejoin="round"
				strokeWidth="1.8"
			/>
		</svg>
	);
}
