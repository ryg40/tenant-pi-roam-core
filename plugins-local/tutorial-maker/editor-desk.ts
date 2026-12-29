// The editor in its frame, and what the page does with it. `editor/editor.js.txt` and `editor/player.js.txt` are copies of
// programs that know nothing of Pi Roam: this file is the only one that calls them, and it uses only what they promise.

import type { ProjectSync, Version } from "./project-sync.ts";

/** A shot, as far as the page reads it. */
export type Shot = {
	readonly id: string;
	readonly title: string;
	readonly seconds: number;
	readonly make: string;
	readonly again: string;
	readonly use: number | null;
	readonly takes: { readonly n: number; readonly file: string; readonly note?: string }[];
};

/** A project, as far as the page reads it. The editor filled in each part that was missing. */
type ProjectData = { readonly host: { image: string | null }; readonly shots: readonly Shot[] };

type Editor = {
	readonly project: ProjectData;
	/** The place of the chosen shot. */
	readonly chosen: number;
	readonly player: {
		readonly time: number;
		readonly seconds: number;
		readonly playing: boolean;
		readonly onTime: (listener: () => void) => () => void;
	};
	/** Takes a whole project as one step of undo; answers the fault, or "". */
	readonly read: (text: string) => string;
	readonly choose: (shot: number, second?: number) => void;
	/** The whole project as the file has it. */
	readonly text: () => string;
};

/** The window of the frame with the two programs in it. */
export type EditorWindow = Window & {
	readonly TutorialEditor?: {
		readonly mount: (element: Element, project: unknown, files: Record<string, string>) => Editor;
		/** The project in `text`, or its fault in words. */
		readonly parse: (text: string) => ProjectData | string;
	};
	readonly TutorialPlayer?: { readonly startOf: (project: ProjectData, shot: number) => number };
};

/** While a person types or drags, nothing from outside takes the place of the fields. */
const BUSY_MS = 1_500;

/** The changes of the person are read from the editor in this step while they come. */
const READ_MS = 200;

/** What the bar over the editor shows of the project. */
export type Facts = { readonly shots: number; readonly seconds: number };

/** The form in which the editor writes `text`, or its fault. */
export function normal(frame: EditorWindow, text: string): { readonly text: string } | { readonly fault: string } {
	const project = frame.TutorialEditor!.parse(text);
	return typeof project === "string" ? { fault: project } : { text: `${JSON.stringify(project, null, "\t")}\n` };
}

/** The editor of one project. */
export class EditorDesk {
	readonly #frame: EditorWindow;
	readonly #editor: Editor;
	/** The addresses of the files by their paths. The editor and the player read this same object. */
	readonly #files: Record<string, string>;
	readonly #ports: EditorPorts;
	/** The pictures, loaded ahead by their addresses: the player asks for one only in the moment that it shows. */
	#pictures = new Map<string, HTMLImageElement>();
	readonly #ending = new AbortController();
	#lastAct = 0;
	#reading: ReturnType<typeof setTimeout> | undefined;
	/** What waits until the person stops typing: the newest of each. */
	readonly #waiting: { disk?: (() => void) | undefined; files?: (() => void) | undefined } = {};
	#waitTimer: ReturnType<typeof setInterval> | undefined;
	#sync: ProjectSync | undefined;

	/** Puts the editor with the project `text` into `frame`. */
	constructor(frame: EditorWindow, text: string, files: Readonly<Record<string, string>>, ports: EditorPorts) {
		this.#frame = frame;
		this.#ports = ports;
		this.#files = { ...files };
		const { signal } = this.#ending;
		// The editor asks before a reload, because it has no place to save to. This listener is there first and stops it.
		frame.addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), { signal });
		for (const act of ["keydown", "input", "pointerdown", "pointermove"] as const)
			frame.addEventListener(
				act,
				(event) => {
					if (event.type !== "pointermove" || (event as PointerEvent).buttons !== 0) this.#lastAct = Date.now();
				},
				{ capture: true, signal },
			);
		// The editor would put a chosen headshot into the project as text. It goes into the folder, as from the bar.
		frame.addEventListener(
			"change",
			(event) => {
				const field = event.target as HTMLInputElement;
				// The browser tells of a field again when the editor takes it away, after `finish` took its text already.
				if (field.value === field.defaultValue) return event.stopImmediatePropagation();
				const file = field.files?.[0];
				// The editor's other field for a file takes a timeline.
				if (file === undefined || !field.accept.startsWith("image/")) return;
				event.stopImmediatePropagation();
				ports.headshot(file);
			},
			{ capture: true, signal },
		);
		this.#editor = frame.TutorialEditor!.mount(
			frame.document.getElementById("editor")!,
			JSON.parse(text),
			this.#files,
		);
		// The player draws after each change. So this hears each one, and reads the text at most each 200 ms.
		this.#editor.player.onTime(() => {
			this.#reading ??= setTimeout(() => this.read(), READ_MS);
		});
		this.#loadAhead();
	}

	#loadAhead(): void {
		const urls = Object.entries(this.#files).flatMap(([file, url]) =>
			/\.(?:mp4|webm|mov)$/i.test(file) ? [] : [url],
		);
		this.#pictures = new Map(
			urls.map((url) => {
				const picture = this.#pictures.get(url) ?? this.#frame.document.createElement("img");
				if (picture.src === "") picture.src = url;
				return [url, picture];
			}),
		);
	}

	/** Connects the editor with the sync of its project. */
	connect(sync: ProjectSync): void {
		this.#sync = sync;
		this.read();
	}

	/** Reads the text of the editor now, and tells the sync when it changed. */
	read(): void {
		clearTimeout(this.#reading);
		this.#reading = undefined;
		const { project, player } = this.#editor;
		this.#ports.facts({ shots: project.shots.length, seconds: player.seconds });
		this.#sync?.edited(this.#editor.text());
	}

	/**
	 * Reads the text with what stands in the field: the editor takes names, titles and numbers only at the end of the
	 * typing. For a radio button or a checkbox a `change` would be a choice that the person did not make.
	 */
	finish(): void {
		const field = this.#frame.document.activeElement as HTMLInputElement | null;
		if ((field?.type === "text" || field?.type === "number") && field.value !== field.defaultValue) {
			field.dispatchEvent(new Event("change"));
			// Taken once: a second time it could change another point, because the editor sorts the points by their time.
			field.defaultValue = field.value;
		}
		this.read();
	}

	/** The project of the disk changed. */
	disk(version: Version): void {
		this.#whenQuiet("disk", () => {
			this.finish();
			this.#sync?.disk(version);
		});
	}

	/** Shows `text`, at the same shot and second. */
	show(text: string): void {
		const { chosen, project } = this.#editor;
		const id = project.shots[chosen]?.id;
		const second = this.#second();
		this.#editor.read(text);
		const at = this.#editor.project.shots.findIndex((shot) => shot.id === id);
		if (at >= 0) this.#editor.choose(at, second);
	}

	/** The project has these files now: another address is another content. */
	files(files: Readonly<Record<string, string>>): void {
		this.#whenQuiet("files", () => {
			this.finish();
			for (const name of Object.keys(this.#files)) if (!(name in files)) delete this.#files[name];
			Object.assign(this.#files, files);
			this.#loadAhead();
			this.#editor.choose(this.#editor.chosen, this.#second());
			this.#addTakes();
		});
	}

	/** Adds each video `takes/<shot>-<n>.mp4` that no shot names yet to its shot. */
	#addTakes(): void {
		const { shots } = this.#editor.project;
		const known = new Set(shots.flatMap((shot) => shot.takes.map(({ file }) => file)));
		const added: string[] = [];
		const project = structuredClone(this.#editor.project);
		for (const file of Object.keys(this.#files).sort()) {
			const [, id, number] = /^takes\/(.+)-(\d+)\.(?:mp4|webm|mov)$/i.exec(file) ?? [];
			const shot = project.shots.find((one) => one.id === id);
			if (shot === undefined || known.has(file)) continue;
			const taken = shot.takes.map(({ n }) => n);
			const n = taken.includes(Number(number)) ? Math.max(...taken) + 1 : Number(number);
			shot.takes.push({ n, file, note: "" });
			added.push(shot.title);
		}
		if (added.length === 0) return;
		this.show(JSON.stringify(project));
		this.#ports.added(added);
	}

	/** The chosen shot. */
	get shot(): Shot {
		return this.#editor.project.shots[this.#editor.chosen]!;
	}

	/** The headshot as the project names it; `null`: the drawn person. */
	get host(): string | null {
		return this.#editor.project.host.image;
	}

	/** Puts the file `path` of the project in the place of the headshot. */
	setHost(path: string, url: string): void {
		this.finish();
		this.#files[path] = url;
		const project = structuredClone(this.#editor.project);
		project.host.image = path;
		this.show(JSON.stringify(project));
		this.read();
	}

	/** Light or dark, as the person chose it in Pi Roam; `undefined`: as the device has it. */
	scheme(scheme: string | undefined): void {
		const { dataset } = this.#frame.document.documentElement;
		if (scheme === undefined) delete dataset.scheme;
		else dataset.scheme = scheme;
	}

	/** Ends the listeners and the timers. The frame goes away with its programs. */
	end(): void {
		this.#ending.abort();
		clearTimeout(this.#reading);
		clearInterval(this.#waitTimer);
	}

	/** The second in the chosen shot. */
	#second(): number {
		const { chosen, player, project } = this.#editor;
		return Math.max(0, player.time - this.#frame.TutorialPlayer!.startOf(project, chosen));
	}

	/** Runs `act` when the person does not type or drag, and no save runs. */
	#whenQuiet(kind: "disk" | "files", act: () => void): void {
		this.#waiting[kind] = act;
		const run = () => {
			if (Date.now() - this.#lastAct < BUSY_MS || this.#sync?.saving) return;
			clearInterval(this.#waitTimer);
			this.#waitTimer = undefined;
			// The project first: it can name a new take already, and then nothing has to be added.
			const { disk, files } = this.#waiting;
			this.#waiting.disk = undefined;
			this.#waiting.files = undefined;
			disk?.();
			files?.();
		};
		this.#waitTimer ??= setInterval(run, READ_MS);
		run();
	}
}

/** What the editor needs from the page around it. */
export type EditorPorts = {
	readonly facts: (facts: Facts) => void;
	/** New takes were added to the shots with these titles. */
	readonly added: (shots: readonly string[]) => void;
	/** The person chose a picture or a video for the headshot in the editor. */
	readonly headshot: (picture: File) => void;
};
