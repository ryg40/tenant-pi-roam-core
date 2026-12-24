// The boundary around a part that another plugin draws: a dialog of `tenant.hc-start`, or the page beside the terminals.
// One that throws takes only itself away, not the window with its terminals.

import { reportError } from "@earendil-works/pi-roam/v1";
import { Component, type ReactNode } from "react";

type BoundaryProps = {
	/** What it draws, for the report of the error. */
	readonly what: string;
	/** What the part shows: another one is drawn again after an error. */
	readonly at?: unknown;
	/** Shows in place of a part that threw; nothing when it is not given. */
	readonly instead?: ReactNode;
	/** The part threw while it rendered and is gone. */
	readonly onFailed?: () => void;
	readonly children: ReactNode;
};

type BoundaryState = { readonly failed: boolean; readonly at: unknown };

/** Renders `children`, or `instead` after they threw. */
export class Boundary extends Component<BoundaryProps, BoundaryState> {
	override state: BoundaryState = { failed: false, at: this.props.at };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	static getDerivedStateFromProps({ at }: BoundaryProps, state: BoundaryState) {
		return at === state.at ? null : { failed: false, at };
	}

	override componentDidCatch(error: unknown): void {
		reportError(`hc-window: ${this.props.what} failed`, error);
		this.props.onFailed?.();
	}

	override render(): ReactNode {
		return this.state.failed ? this.props.instead : this.props.children;
	}
}
