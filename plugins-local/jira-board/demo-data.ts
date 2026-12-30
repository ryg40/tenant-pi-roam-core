// The made-up tickets of the demo: a small ferry company that builds its booking app. No real person, company or address.

import type { Hue, TypeMark } from "./own.ts";

/** What the ticks and the choices of the demo are kept under. No real Jira has it. */
export const DEMO_PLACE = "";

/** The projects of the demo. They are ticked until a person takes the tick away. */
export const DEMO_PROJECTS = [
	{ id: "1", key: "TIDE", name: "Tide", style: "company" },
	{ id: "2", key: "PIER", name: "Pier", style: "team" },
] as const;

/** The persons, by the short name that the tickets use. */
export const PEOPLE = {
	mo: "Mona Adler",
	ju: "Jun Okabe",
	pi: "Pilar Reyes",
	an: "Anselm Voss",
	fa: "Fatou Diarra",
	le: "Leo Brandt",
	si: "Signe Holm",
	ra: "Ravi Menon",
} as const;

/** The epics of the Tide board. */
export const EPICS: Readonly<Record<string, { readonly name: string; readonly hue: Hue }>> = {
	"TIDE-1": { name: "Booking in three taps", hue: "purple" },
	"TIDE-2": { name: "Works at sea", hue: "teal" },
	"TIDE-3": { name: "Boarding", hue: "orange" },
	"TIDE-4": { name: "Prices and refunds", hue: "green" },
	"TIDE-5": { name: "Crew desk", hue: "blue" },
};

/** The epics of the Harbour ops Kanban board: Jira gives both no colour (`grey`). */
export const PIER_EPICS: Readonly<Record<string, { readonly name: string; readonly hue: Hue }>> = {
	"PIER-1": { name: "Winter mooring", hue: "grey" },
	"PIER-2": { name: "Dock lighting", hue: "grey" },
};

/** One made-up ticket: the column's place, the type, priority, person, epic, points, labels, summary and extras. */
export type Row = {
	readonly at: 0 | 1 | 2 | 3 | 4 | 5;
	readonly type: TypeMark;
	readonly level: 1 | 2 | 3 | 4 | 5;
	readonly who: keyof typeof PEOPLE | null;
	readonly epic: keyof typeof EPICS | null;
	readonly points: number | null;
	readonly labels: readonly string[];
	readonly summary: string;
	/** The days that it has its status. */
	readonly days: number;
	readonly subtasks?: readonly [done: number, all: number];
	readonly flagged?: boolean;
	/** In days from now. */
	readonly due?: number;
	readonly comments?: number;
	readonly links?: number;
};

/** One made-up ticket of the sparse Harbour ops Kanban board. */
export type PierRow = {
	readonly at: 0 | 1 | 2 | 3;
	readonly type: "task" | "bug" | "story";
	readonly who: keyof typeof PEOPLE | null;
	readonly epic: keyof typeof PIER_EPICS | null;
	readonly labels: readonly string[];
	readonly summary: string;
	/** The days that it has its status. */
	readonly days: number;
	readonly comments?: number;
};

const LETTERS = { s: "story", t: "task", b: "bug", f: "feature" } as const;
const PLACES = { r: 0, p: 1, c: 2, q: 3, l: 4, d: 5 } as const;

/** One line: `place type level who epic points days labels | summary | extras`. `-` is none. */
const LINES = `
r s2 mo 1 5 2 mobile | Pay with a saved card from the ticket page | sub=0/4 com=3
r b1 ju 2 3 1 offline,sync | Tickets vanish when the phone wakes up without a network | com=6 due=2 link=1
r s3 pi 3 3 4 web | Show the boarding gate as soon as the berth is known | com=1
r t3 - 5 2 6 crew | Export the crew list of a sailing as a table | -
r s3 le 1 8 3 mobile,design | Choose a cabin on a drawn deck plan | sub=0/6 com=4 link=2
r b2 fa 4 2 1 payments | Refund shows the wrong currency after a change of harbour | com=2 due=1
r t4 - - 1 9 cleanup | Remove the old season prices from the search index | -
r s3 si 2 5 2 offline | Keep the timetable of the next seven days on the phone | sub=0/3
r f3 ra 5 5 5 crew,push | Send a message to all guests of one sailing | com=2
r t3 an - 3 8 ci | Run the checks of the booking flow in half the time | com=1
r b3 mo 3 1 2 web | Long names push the boarding button off the card | -
r s4 - 1 3 11 research | Offer the return trip after a booking | com=5
r t2 ju 4 3 1 payments | Rotate the keys of the payment provider before March | due=6 flag
r s3 pi 3 5 3 accessibility | Read the boarding steps aloud | sub=0/2 com=1
p s1 mo 1 8 3 mobile,design | Book a crossing for the same people as last time | sub=3/5 com=9 link=2
p b1 ju 2 5 2 sync,offline | Two phones with one booking fight over the seat | sub=1/3 com=12 flag due=0
p s2 si 2 5 4 offline | Show how old the shown timetable is | sub=2/3 com=4
p t2 an - 3 1 ci,infra | Move the nightly import to the new queue | com=2
p s2 fa 4 5 6 payments,web | Split one payment over two people | sub=2/6 com=7
p b2 le 3 2 1 scanner | Gate scanner takes two seconds in direct sunlight | com=3 due=1
p s3 pi 3 3 2 accessibility | Larger type in the boarding pass | sub=1/2
p t3 ra 5 2 3 crew | Fill the shift plan from the timetable | com=1
p f2 mo 5 8 9 crew,maps | Live map of all ships for the crew desk | sub=4/9 com=14 link=3 due=-1
c s2 ju 1 5 1 mobile | Search a crossing by the name of an island | sub=4/4 com=5
c b2 an - 2 2 infra | Queue keeps a message after a restart of the worker | com=3
c s3 si 2 3 1 offline,design | A quiet banner in place of the red offline page | sub=2/2 com=6
c t3 fa 4 2 3 payments | Round prices the same way in the app and on the receipt | com=2
c s1 le 3 5 5 scanner | Board a group with one scan | sub=5/6 com=8 link=1 due=3
c b3 ra 5 1 1 crew | Night shift starts one hour late in the plan after the clock change | com=1
c t4 pi - 1 2 cleanup | Drop the last two icons of the old set | -
q s2 mo 1 5 2 mobile,web | One price for the family, shown before the seats | sub=3/3 com=4
q b1 fa 4 3 1 payments | Voucher can be used a second time within a minute | com=9 due=0 link=1
q s3 si 2 3 3 offline | Buy at sea, pay in the harbour | sub=2/2 com=5
q t2 an - 5 4 infra,security | Sign the tickets with a key for each ship | sub=3/4 com=6
q b3 ju 1 1 1 mobile | Keyboard covers the name of the last passenger | com=2
q s3 ra 5 3 6 crew | Mark a berth as closed from the phone | com=3 flag
l s2 pi 3 5 1 web,accessibility | Boarding steps with a screen reader, from the car deck to the seat | sub=4/4 com=7
l b2 le 3 2 2 scanner | Scanner accepts a ticket of yesterday's sailing | com=5
l t3 mo - 2 1 release | Notes for the crew about release 4.2 | com=1
l s3 fa 4 3 3 payments | Refund to the card without a call | sub=3/3 com=4
d s1 mo 1 8 1 mobile | Sign in with a code from the paper ticket | sub=5/5 com=11
d b1 ju 2 3 2 sync | Lost booking after an update of the app | com=8 link=1
d s2 si 2 5 3 offline | Boarding pass opens in flight mode | sub=3/3 com=5
d t3 an - 2 2 infra | One log for all harbour servers | com=1
d s3 pi 3 3 4 web | Show the wait at the car lanes | com=2
d b2 le 3 1 1 scanner | Beep twice for a ticket of another day | com=3
d t2 fa 4 3 5 payments | Move the receipts to the new template | sub=2/2 com=2
d s2 ra 5 5 6 crew | See who is on board, by deck | sub=4/4 com=6
d b3 mo - 1 3 web | Footer covers the last row on small screens | -
d s3 ju 1 3 7 mobile | Remember the last harbour | com=1
d t4 an - 1 8 cleanup,ci | Delete the branch builds of last year | -
d f3 si 2 5 6 offline,maps | Harbour maps without a network | sub=3/3 com=4
d s2 le 3 3 5 scanner,design | Green, amber and red that also work without colour | com=9
d b2 fa 4 2 4 payments | Price changes while the payment page is open | com=5 link=2
d t3 pi - 2 9 docs | Write down how a berth gets its number | -
d s3 ra 5 3 8 crew | Swap a shift with one press | sub=2/2 com=3
`;

/** The tickets of the Tide demo board. */
export const ROWS: readonly Row[] = LINES.trim()
	.split("\n")
	.map((line) => {
		const [head = "", summary = "", extra = ""] = line.split(" | ");
		const [place = "r", type = "t3", who = "-", epic = "-", points = "0", days = "0", labels = ""] = head.split(" ");
		const value = (name: string) => new RegExp(`\\b${name}=(-?[\\d/]+)`).exec(extra)?.[1];
		const [done, all] = (value("sub") ?? "").split("/").map(Number);
		const due = value("due");
		return {
			at: PLACES[place as keyof typeof PLACES],
			type: LETTERS[type[0] as keyof typeof LETTERS],
			level: Number(type[1]) as Row["level"],
			who: who === "-" ? null : (who as keyof typeof PEOPLE),
			epic: epic === "-" ? null : `TIDE-${epic}`,
			points: Number(points),
			days: Number(days),
			labels: labels.split(",").filter((label) => label !== ""),
			summary,
			...(done === undefined || all === undefined ? {} : { subtasks: [done, all] as const }),
			...(due === undefined ? {} : { due: Number(due) }),
			flagged: /\bflag\b/.test(extra),
			comments: Number(value("com") ?? 0),
			links: Number(value("link") ?? 0),
		};
	});

const PIER_PLACES = { t: 0, p: 1, r: 2, d: 3 } as const;
const PIER_LETTERS = { s: "story", t: "task", b: "bug" } as const;

/** 27 Kanban tickets: no sprint, no points, all Medium priority, no due dates, 2 grey epics, 20 unassigned. */
const PIER_LINES = `
t t - 1 2 mooring | Replace frayed stern lines on berth four before the next storm warning | -
t b - 2 6 lighting,electrical | Floodlight relay trips twice each night when rain reaches the junction box on quay two | com=3
t t - - 1 - | Paint tide gauge marks on the east concrete wall | -
t s mo 1 3 signage,winter | Print updated winter berth map for visiting skippers and post it at the fuel dock | com=2
t t - 2 9 - | Label breaker switches inside the south pier cabinet | -
t b - - 4 electrical | Gate keypad stays dark for ten seconds after someone unlocks it from the office | com=1
t t - 1 11 safety,winter,inspection | Inspect life rings and throw lines along the north breakwater before ice forms | -
t s - - 0 - | Keep spare wooden fenders beside the crane ramp | -
t t - 2 3 lighting | Check photocell angle on the harbour entrance lamp post | -
p t an 1 5 mooring,safety | Install heavier cleats on pontoon C so long barges can double up in crosswinds | com=4
p b - 2 2 lighting | Lamp six flickers every five seconds while the shore power heater runs | com=2
p t fa - 6 ops | Sweep gravel off the slipway after the Friday dredging work | -
p s - 1 8 winter | Write short checklist for closing fresh water taps during a hard freeze | -
p t ra 2 1 electrical,lighting,maintenance | Pull spare armoured cable through the west conduit before sealing the trench | com=5
p t - - 3 - | Order zinc anodes for the floating service platform | -
r t - 1 2 mooring | Verify bollard tension test sheet from the contractor visit | com=1
r b si 2 4 lighting | Dimmer timer ignores the Sunday schedule after power returns | com=3
r t - - 1 ops,docs | Update night watch handover note with new radio channel | -
r s - 1 7 - | Confirm winter crane booking hours with the boatyard manager | -
d t ju 1 2 mooring | Secure loose ladder rungs on quay one | com=1
d t - 2 4 lighting | Replace cracked glass lens on walkway bollard three | -
d b - - 1 electrical | Shore socket lid jams shut when wet | com=2
d t le 1 5 safety | Clear seaweed from the emergency stairs near the ferry slip | -
d t - - 3 - | Restock ear protection and gloves in the shed | -
d s - 2 6 lighting,ops | Document the reset steps for the quay lamp controller when the breaker trips overnight | com=1
d t - 1 8 - | Oil winch drum on the dinghy hoist | -
d b - - 2 - | Door latch on the oil store scrapes the frame in cold weather | -
`;

/** The tickets of the Harbour ops Kanban demo board. */
export const PIER_ROWS: readonly PierRow[] = PIER_LINES.trim()
	.split("\n")
	.map((line) => {
		const [head = "", summary = "", extra = ""] = line.split(" | ");
		const [place = "t", type = "t", who = "-", epic = "-", days = "0", labels = "-"] = head.split(" ");
		const com = /\bcom=(\d+)/.exec(extra)?.[1];
		return {
			at: PIER_PLACES[place as keyof typeof PIER_PLACES],
			type: PIER_LETTERS[type as keyof typeof PIER_LETTERS],
			who: who === "-" ? null : (who as keyof typeof PEOPLE),
			epic: epic === "-" ? null : `PIER-${epic}`,
			days: Number(days),
			labels: labels === "-" ? [] : labels.split(",").filter((label) => label !== ""),
			summary,
			...(com === undefined ? {} : { comments: Number(com) }),
		};
	});

/** What the persons say in the comments. */
export const SAYINGS = [
	"Seen on two phones yesterday, both on the car deck. It comes back when the network returns.",
	"I have a first version. The part with the seats is slower than I like, so I look at that next.",
	"The crew asks for this before the season starts. Can we show it to them on Thursday?",
	"Works for me now. One question is left: what do we show when the berth changes twice?",
	"I tried it with gloves and in the rain. The button needs more room.",
	"The numbers fit the ones of the harbour office.",
];
