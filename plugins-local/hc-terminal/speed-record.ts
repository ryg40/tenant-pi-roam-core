// What the measuring of the terminals writes, and nothing else: times, sizes, counts and kinds. Every field is a number
// or one word of a fixed list, so no text, title, key, path or address of a terminal can get into a record: the server
// checks each one by this schema (`own.ts`, `measured`) and refuses a record with anything more.

import { arr, int, nullable, num, obj, oneOf, type Static } from "@earendil-works/pi-roam/v1";

const Ms = num({ min: 0, max: 600_000 });
const Count = int({ min: 0, max: 0xffff_ffff });

/** The steps of the page to a terminal that shows, in their order. Each is a time in ms since the key or the press. */
export const STEPS = [
	/** The page began to draw the terminal. */
	"mounted",
	/** The font is there, and it connects. */
	"connects",
	/** The server gave the address of the socket. */
	"attached",
	/** The first beat came over the open socket, and `hello` went out. */
	"open",
	/** The size of the terminal came. */
	"screen",
	/** The first output came. */
	"output",
	/** The first output is in the page's terminal, and its rows are made. */
	"drawn",
	/** The browser painted them. */
	"painted",
	/** It is not dimmed any more and has the focus: it takes keys. */
	"ready",
] as const;

/** One of these steps. */
export type Step = (typeof STEPS)[number];

/** What the server did for `hello`, each a time in ms since it came. */
export const ServerSteps = obj({
	/** The connection to hc is open. */
	core: Ms,
	/** hc attached the viewer, and the observer. */
	viewer: Ms,
	observer: Ms,
	/** The first output of hc went out to the page. It can come before the answer for the observer is read. */
	output: Ms,
});

/** What the server did for `hello`. */
export type ServerSteps = Static<typeof ServerSteps>;

/** One switch: the way from the key or the press to the terminal that takes the keys then, until it does. */
export const SpeedRecord = obj({
	/** Counts the switches since the measuring began. The same number goes along to the server. */
	action: Count,
	by: oneOf("key", "press", "page"),
	/** Whether this page showed the terminal before, and where it is. */
	known: oneOf("known", "new"),
	where: oneOf("here", "machine"),
	/** The last step that it came to before the person went on to another terminal, or `ready`. */
	end: oneOf(...STEPS, "none"),
	steps: arr(nullable(Ms), { max: STEPS.length }),
	server: nullable(ServerSteps),
	/** The bytes of output until it was drawn, and the size in cells. */
	bytes: Count,
	cols: Count,
	rows: Count,
	/** The size of the browser's window, in px, and the pixels of the screen for one of them. */
	width: Count,
	height: Count,
	scale: num({ min: 0, max: 100 }),
	/** The terminals that the page draws now. */
	drawn: Count,
	/** The frames that took more than 50 ms on the way, and their time. */
	longFrames: Count,
	longMs: Ms,
	/** What was typed since the last record: how many keys (a paste counts as one), and the time from a key to its picture. */
	keys: Count,
	keyMedian: nullable(Ms),
	keyP95: nullable(Ms),
});

/** One switch. */
export type SpeedRecord = Static<typeof SpeedRecord>;
