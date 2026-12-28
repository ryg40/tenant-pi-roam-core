// Material icon names used by toast senders, mapped to Pi Roam's `/v1/web` icon components.

import {
	CheckIcon,
	DescriptionIcon,
	ErrorIcon,
	HowToVoteIcon,
	InfoIcon,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";

const ICONS: Readonly<Record<string, ComponentType>> = {
	check: CheckIcon,
	description: DescriptionIcon,
	error: ErrorIcon,
	how_to_vote: HowToVoteIcon,
	info: InfoIcon,
	warning: WarningIcon,
};

/** The Pi Roam icon component for `name`, falling back to `InfoIcon`. */
export function iconFor(name: string): ComponentType {
	return Object.hasOwn(ICONS, name) ? ICONS[name] : InfoIcon;
}
