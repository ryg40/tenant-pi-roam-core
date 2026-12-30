// The shapes on the buttons, from the icons of the design system. Pi Roam hands plugins only a part of these icons, so the
// others stand here by their outline.
//
// The outlines are Google Material Symbols, licensed under the Apache License 2.0, as in `@earendil-works/elanor-icons-react`.

import { CheckIcon, CloseIcon, DeleteIcon, RedoIcon, TitleIcon, UndoIcon } from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";
import type { Press } from "./keys.ts";

const OUTLINES = {
	select: "m312-397 85-107h169L312-712v315ZM537-96 399-391 240-192v-672l528 432H486l138 295-87 41ZM397-504Z",
	box: "M96-192v-576h768v576H96Zm72-72h624v-432H168v432Zm0 0v-432 432Z",
	arrow: "m243-192-51-51 429-429H384v-72h360v360h-72v-237L243-192Z",
	crop: "M696-48v-144H264q-29.7 0-50.85-21.15Q192-234.3 192-264v-432H48v-72h144v-144h72v648h648v72H768v144h-72Zm0-288v-360H336v-72h360q29.7 0 50.85 21.15Q768-725.7 768-696v360h-72Z",
	cut: "M744-144 480-407l-87 88q8 16 11.5 32.85 3.5 16.86 3.5 33.71 0 65.44-45 110.94T252-96q-64.35 0-110.18-45.5Q96-187 96-252t45.5-110.5Q187-408 252.44-408q16.85 0 33.71 4Q303-400 319-392l88-87-88-88q-16 8-32.85 11.5-16.86 3.5-33.71 3.5-65.44 0-110.94-45.5T96-708q0-65 45.5-110.5T252-864q65 0 110.5 45.5T408-707.56q0 16.85-3.5 33.71Q401-657 393-641l471 469v28H744ZM595-520l-74-74 223-222h120v28L595-520ZM252.25-624q34.75 0 59.25-24.75t24.5-59.5q0-34.75-24.75-59.25t-59.5-24.5q-34.75 0-59.25 24.75t-24.5 59.5q0 34.75 24.75 59.25t59.5 24.5ZM480-456q9.6 0 16.8-7.2 7.2-7.2 7.2-16.8 0-9.6-7.2-16.8-7.2-7.2-16.8-7.2-9.6 0-16.8 7.2-7.2 7.2-7.2 16.8 0 9.6 7.2 16.8 7.2 7.2 16.8 7.2ZM252.25-168q34.75 0 59.25-24.75t24.5-59.5q0-34.75-24.75-59.25t-59.5-24.5q-34.75 0-59.25 24.75t-24.5 59.5q0 34.75 24.75 59.25t59.5 24.5Z",
	copy: "M360-240q-29.7 0-50.85-21.15Q288-282.3 288-312v-480q0-29.7 21.15-50.85Q330.3-864 360-864h384q29.7 0 50.85 21.15Q816-821.7 816-792v480q0 29.7-21.15 50.85Q773.7-240 744-240H360Zm0-72h384v-480H360v480ZM216-96q-29.7 0-50.85-21.15Q144-138.3 144-168v-552h72v552h456v72H216Zm144-216v-480 480Z",
	rotate:
		"M424-84q-70 0-131-26.5t-106.5-72Q141-228 114.5-289T88-420q0-140 99-239.5T430-756l-57-57 51-51 144 144-144 144-51-51 57-57q-115-2-192.5 76.5T160-420q0 109 77.5 186.5T424-156q36 0 70-9.5t63-26.5l52 52q-40 27-86.5 41.5T424-84Zm240-96L424-420l240-240 240 240-240 240Zm0-102 138-138-138-138-138 138 138 138Zm0-138Z",
	mirror:
		"M385-144H216q-29.7 0-50.85-21.15Q144-186.3 144-216v-528q0-29.7 21.15-50.85Q186.3-816 216-816h169v72H216v528h169v72Zm59 96v-864h72v864h-72Zm150-96v-72h72v72h-72Zm0-600v-72h72v72h-72Zm150 600v-72h72q0 30-21.15 51T744-144Zm0-150v-72h72v72h-72Zm0-150v-72h72v72h-72Zm0-150v-72h72v72h-72Zm0-150v-72q29.7 0 50.85 21.15Q816-773.7 816-744h-72Z",
	front: "M360-288q-29.7 0-50.85-21.15Q288-330.3 288-360v-384q0-29.7 21.15-50.85Q330.3-816 360-816h384q29.7 0 50.85 21.15Q816-773.7 816-744v384q0 29.7-21.15 50.85Q773.7-288 744-288H360Zm0-72h384v-384H360v384ZM216-216v72q-29.7 0-50.85-21.15Q144-186.3 144-216h72Zm-72-80v-72h72v72h-72Zm0-152v-72h72v72h-72Zm0-152v-72h72v72h-72Zm152 456v-72h72v72h-72Zm152 0v-72h72v72h-72Zm152 0v-72h72v72h-72Z",
	back: "M216-144q-29.7 0-50.85-21.15Q144-186.3 144-216v-456h72v456h456v72H216Zm144-216v72q-29.7 0-50.85-21.15Q288-330.3 288-360h72Zm-72-80v-72h72v72h-72Zm0-152v-72h72v72h-72Zm72-152h-72q0-29.7 21.15-50.85Q330.3-816 360-816v72Zm80 456v-72h72v72h-72Zm0-456v-72h72v72h-72Zm152 0v-72h72v72h-72Zm0 456v-72h72v72h-72Zm152-456v-72q29.7 0 50.85 21.15Q816-773.7 816-744h-72Zm0 384h72q0 29.7-21.15 50.85Q773.7-288 744-288v-72Zm0-80v-72h72v72h-72Zm0-152v-72h72v72h-72Z",
} satisfies Partial<Record<Press, string>>;

const GIVEN: Partial<Record<Press, ComponentType>> = {
	text: TitleIcon,
	remove: DeleteIcon,
	undo: UndoIcon,
	redo: RedoIcon,
	leave: CloseIcon,
	done: CheckIcon,
};

/** The shape for `press`; nothing for one without a shape. */
export function PressIcon({ press }: { readonly press: Press }) {
	const Given = GIVEN[press];
	if (Given !== undefined) return <Given />;
	const outlines: Partial<Record<Press, string>> = OUTLINES;
	const outline = outlines[press];
	if (outline === undefined) return null;
	return (
		<svg aria-hidden="true" fill="currentColor" height="20" viewBox="0 -960 960 960" width="20">
			<path d={outline} />
		</svg>
	);
}
