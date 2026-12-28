// Empty-state card used by the host shell while data is loading or offline.

import { EmptyState } from "@earendil-works/elanor-react";
import styles from "./states.module.css";

/** A state without content. */
export function Empty({ title }: { readonly title: string }) {
	return (
		<EmptyState.Root className={styles.empty} data-servr-empty="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={2}>{title}</EmptyState.Title>
				</EmptyState.Copy>
			</EmptyState.Body>
		</EmptyState.Root>
	);
}
