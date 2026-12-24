// A state with nothing to list.

import { EmptyState } from "@earendil-works/elanor-react";
import type { ReactNode } from "react";

/** A state with nothing to list. */
export function Empty({ title, children }: { readonly title: string; readonly children?: ReactNode }) {
	return (
		<EmptyState.Root data-hc-chat-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
					{children === undefined ? null : <EmptyState.Description>{children}</EmptyState.Description>}
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
