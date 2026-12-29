// The model chooser of `tenant.hc-start` (`start-parts.tsx`). Without that plugin the model stays a plain label.

import { plugin } from "@earendil-works/pi-roam/v1/web";

export const ModelChoice = plugin("tenant.hc-start").component<{
	readonly program: string;
	readonly machine: string | null;
	readonly value: string;
	readonly disabled: boolean;
	readonly label: string;
	readonly onPick: (model: string) => void;
}>("model-choice");
