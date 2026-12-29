// The order for an agent that records one shot again. The person copies it into the chat of an agent: this plugin starts
// none. It is in plain English, as the prompts of Pi Roam are, and it is complete: the agent needs nothing else.

import type { Shot } from "./editor-desk.ts";

/** The order for `shot` of the project in the folder `path`. `files`: the names of the files that the project has. */
export function orderOf(path: string, shot: Shot, files: readonly string[]): string {
	const numbers = [
		...shot.takes.map(({ n }) => n),
		...files.flatMap((file) =>
			file.startsWith(`takes/${shot.id}-`) ? [Number(/-(\d+)\.\w+$/.exec(file)?.[1])] : [],
		),
	];
	const next = Math.max(0, ...numbers.filter(Number.isFinite)) + 1;
	const used = shot.takes.find(({ n }) => n === shot.use);
	return `Record one shot of a tutorial video again.

Project folder: ${path}
Shot: "${shot.id}" (${shot.title}), ${shot.seconds} seconds
What plays now: ${used === undefined ? "the pictures of the shot, no take yet" : used.file}

What shall be different:
${shot.again.trim() || "(no note: record it as described below)"}

What to record:
${shot.make.trim() || "(no description: follow the texts and the cursor of the shot in project.json)"}

How:
1. Read the shot "${shot.id}" in ${path}/project.json. Its times are seconds in the shot, its points are pixels of an area of 1536 x 972.
2. Record only that area, the upper left of the picture: 1536 x 972 pixels, 30 pictures in a second, ${shot.seconds} seconds, H.264 in MP4 (yuv420p), no sound. The captions below it, the column on the right and the headshot come from the project.
3. Start and end with the whole desktop and with the cursor at its first point. Use nothing of the shots before or after it.
4. Show no real name, address, account or session.
5. Write the video beside its place first, then move it to ${path}/takes/${shot.id}-${next}.mp4. Write over no other take.
6. Do not change project.json: the page Tutorial Maker adds the take to the shot by itself.
`;
}
