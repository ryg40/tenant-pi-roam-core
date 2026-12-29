// A new project: three shots that show how a video works, with one drawn picture. The page of the player gives the rest:
// the desktop on 80 % of the width with the captions in the lowest 10 %, the column of the text on 20 %, and the headshot
// with the microphone in the lowest 30 % of that column. The captions come from what is said.

import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isName, PROJECT_FILE } from "./folder.ts";
import type { Created } from "./own.ts";

const WHOLE = { x: 768, y: 486, scale: 1 };
const REST = { x: 1400, y: 880, press: false };
const PICTURE = "captures/example.svg";

const window = { from: 0, file: PICTURE, frame: "window", title: "Your program" };

const shots = [
	{
		id: "welcome",
		title: "The whole picture",
		seconds: 8,
		still: 4,
		proof: [],
		heading: "What you will see",
		bullets: [
			{ text: "Your program is on the left", from: 0.5, to: 4 },
			{ text: "The text on the right follows it", from: 4, to: 7.5 },
		],
		say: "Say in one or two sentences what the viewer can do at the end.",
		capture: [window],
		camera: [{ t: 0, ...WHOLE }],
		cursor: [
			{ t: 0, ...REST },
			{ t: 4, x: 420, y: 420, press: false },
			{ t: 7.5, ...REST },
		],
		make: "Start: the program is open, with the whole desktop. Move the cursor slowly over the list. End: as at the start.",
		takes: [],
		use: null,
		again: "",
	},
	{
		id: "press",
		title: "A press and a zoom",
		seconds: 9,
		still: 4.5,
		proof: [],
		heading: "One thing at a time",
		bullets: [
			{ text: "The camera goes to the place that matters", from: 1, to: 4 },
			{ text: "The cursor presses the button", from: 4, to: 6.5 },
		],
		say: "Say what the button does, while the cursor presses it.",
		capture: [window],
		camera: [
			{ t: 0, ...WHOLE },
			{ t: 2.5, x: 1130, y: 330, scale: 2 },
			{ t: 8, ...WHOLE },
		],
		cursor: [
			{ t: 0, ...REST },
			{ t: 4, x: 1268, y: 191, press: true },
			{ t: 8.5, ...REST },
		],
		make: "Start: the program is open. Press the yellow button. Wait until the new row shows. End: the whole desktop.",
		takes: [],
		use: null,
		again: "",
	},
	{
		id: "end",
		title: "The end",
		seconds: 6,
		still: 3,
		proof: [],
		heading: "Try it yourself",
		bullets: [{ text: "Name the first step of the viewer", from: 0.5, to: 5.5 }],
		say: "Say where the viewer finds the program.",
		capture: [window],
		camera: [{ t: 0, ...WHOLE }],
		cursor: [{ t: 0, ...REST }],
		make: "Start and end: the program is open, with the whole desktop. Nothing moves.",
		takes: [],
		use: null,
		again: "",
	},
];

/** The timeline of a new project with the title `name`, as its file has it. No two are the same, also with one name. */
export function templateOf(name: string): string {
	const project = {
		version: 1,
		// A page that is still open with an older video of this name knows by it that this is another one.
		created: new Date().toISOString(),
		edition: name,
		title: name,
		size: { w: 1920, h: 1080 },
		fps: 30,
		host: { name: "", image: null },
		shots,
	};
	return `${JSON.stringify(project, null, "\t")}\n`;
}

const row = (y: number, width: number) =>
	`<circle cx="372" cy="${y}" r="16" fill="#d5e4e6"/><rect x="408" y="${y - 9}" width="${width}" height="18" rx="9" fill="#c9d3d6"/>`;

/** The drawn window of a program that does not exist: a list and a yellow button. */
const EXAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" width="1280" height="800">
<rect width="1280" height="800" fill="#fbfcfc"/><rect width="280" height="800" fill="#eef3f3"/>
<rect x="32" y="36" width="150" height="22" rx="11" fill="#33748a"/>
${[110, 160, 210, 260].map((y, at) => `<rect x="32" y="${y}" width="${[170, 130, 190, 150][at]}" height="16" rx="8" fill="#b9c9cd"/>`).join("")}
<rect x="336" y="88" width="260" height="30" rx="15" fill="#22343b"/><rect x="1010" y="78" width="170" height="50" rx="12" fill="#f3c65b"/><rect x="1046" y="94" width="98" height="18" rx="9" fill="#5b4513"/>
<rect x="336" y="170" width="844" height="540" rx="18" fill="#fff" stroke="#dbe4e6" stroke-width="2"/>
${[230, 310, 390, 470, 550, 630].map((y, at) => row(y, [520, 430, 610, 380, 560, 470][at] ?? 400)).join("")}
</svg>
`;

/** Makes the project `name` in `folder`. It never writes into a folder that is there already. */
export async function createProject(folder: string, name: string): Promise<Created> {
	if (!isName(name) || name !== name.trim()) return { kind: "refused", why: "name", detail: "" };
	const path = join(folder, name);
	let made = false;
	try {
		await mkdir(folder, { recursive: true });
		await mkdir(path);
		made = true;
		await Promise.all(["captures", "takes"].map((place) => mkdir(join(path, place))));
		await writeFile(join(path, PICTURE), EXAMPLE);
		await writeFile(join(path, PROJECT_FILE), templateOf(name));
		return { kind: "created", name };
	} catch (error) {
		if (made) await rm(path, { recursive: true, force: true });
		// Trust boundary: an error of the file system is untyped.
		const code = error instanceof Error && "code" in error ? String(error.code) : String(error);
		return { kind: "refused", why: code === "EEXIST" && !made ? "exists" : "io", detail: code };
	}
}
