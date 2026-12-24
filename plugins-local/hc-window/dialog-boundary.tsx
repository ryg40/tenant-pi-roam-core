// The boundary around a dialog of `tenant.hc-start`: one that throws takes only itself away, not the window with its
// terminals.

import { reportError } from "@earendil-works/pi-roam/v1";
import { Component, type ReactNode } from "react";

type BoundaryProps = {
	/** The dialog threw while it rendered and is gone. */
	readonly onFailed: () => void;
	readonly children: ReactNode;
};

/** Renders `children`, or nothing after they threw. */
export class DialogBoundary extends Component<BoundaryProps, { readonly failed: boolean }> {
	override state = { failed: false };

	static getDerivedStateFromError() {
		return { failed: true };
	}

	override componentDidCatch(error: unknown): void {
		reportError("hc-window: a dialog of tenant.hc-start failed", error);
		this.props.onFailed();
	}

	override render(): ReactNode {
		return this.state.failed ? null : this.props.children;
	}
}
