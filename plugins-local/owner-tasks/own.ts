// What an owner's page reads and calls: the open tasks of the coordinators, the answers, and the notices of a device.

import {
	arr,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nullable,
	obj,
	oneOf,
	opt,
	Server,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ownerTasksPlugin } from "./plugin.ts";

/** One choice of a task. `chosen`: picked, and it still waits for its Confirm. */
const Choice = obj({ id: str(), text: str(), chosen: bool() });

/** One open task. */
export const Task = obj({
	/** The question's own name: it stays the same while the question does, also in a newer report. */
	key: str(),
	/** The letter of the row in the coordinator's report. */
	label: str(),
	text: str(),
	/** The context lines of the report, at most two. */
	lines: arr(str()),
	/** The producer's words about the row (`risk`, `owner step`), or `""`. */
	note: str(),
	/** When this plugin first saw it: the producer gives no time. */
	since: EpochMs,
	choices: arr(Choice),
	/** The longest own answer, or `null` while the task takes no answer (its choices are still written). */
	ownAnswer: nullable(int()),
	/** A picked answer with a risk: it counts only after a Confirm of this version. */
	confirm: nullable(obj({ version: str(), text: str() })),
});

/** One open task. */
export type Task = Static<typeof Task>;

/** A task with an answer that is not sent yet. */
export const Answered = obj({ key: str(), label: str(), text: str(), lines: arr(str()), answer: str() });

/** A task with an answer that is not sent yet. */
export type Answered = Static<typeof Answered>;

/** One coordinator that has tasks. A text that the producer does not give is `""`. */
export const Coordinator = obj({
	/** Its terminal's address in hc, with the machine: `t7`, `laptop/t7`. */
	address: str(),
	name: str(),
	space: str(),
	/** The producer's name of this state of the report: an answer names it. */
	revision: str(),
	/** The producer's own lines: what an answer waits for, a refusal, rows that it left out. */
	status: arr(str()),
	tasks: arr(Task),
	answered: arr(Answered),
	/** The send of the answers above, for exactly this version of them; `null` while nothing can be sent. */
	send: nullable(obj({ version: str(), text: str() })),
	canClose: bool(),
});

/** One coordinator that has tasks. */
export type Coordinator = Static<typeof Coordinator>;

/** Why there is no link to a producer. */
export const LostWhy = oneOf("no-producer", "ended", "silent", "protocol");

/** Why there is no link to a producer. */
export type LostWhy = Static<typeof LostWhy>;

/** The producer of one machine (`""`: the Pi's own). Only a `live` one has coordinators in the list. */
export const Source = obj({
	machine: str(),
	link: union([
		obj({ kind: lit("connecting") }),
		obj({ kind: lit("live") }),
		obj({ kind: lit("lost"), why: LostWhy, since: EpochMs }),
	]),
});

/** The producer of one machine. */
export type Source = Static<typeof Source>;

/** The list: nothing old is kept for a producer without a link. `unreadable`: the configuration file has an error. */
export const Overview = union([
	obj({ kind: lit("unreadable") }),
	obj({ kind: lit("list"), sources: arr(Source), coordinators: arr(Coordinator) }),
]);

/** The list. */
export type Overview = Static<typeof Overview>;

const Id = str({ min: 1, max: 300 });

/** One click of the owner, with what the page showed: it is refused when that is not the current state. */
export const Press = union([
	obj({ kind: lit("choose"), address: Id, revision: Id, key: Id, choice: Id, text: str({ max: 20_000 }) }),
	obj({ kind: lit("own"), address: Id, revision: Id, key: Id, text: str({ min: 1, max: 4_000 }) }),
	obj({ kind: lit("confirm"), address: Id, revision: Id, key: Id, version: Id }),
	obj({ kind: lit("undo"), address: Id, revision: Id, key: Id, answer: str({ max: 4_000 }) }),
	obj({ kind: lit("send"), address: Id, revision: Id, version: Id }),
	obj({ kind: lit("close"), address: Id, revision: Id }),
]);

/** One click of the owner. */
export type Press = Static<typeof Press>;

/** The tasks, for owners only. `open` counts them for the title bar (`null`: not known). */
export const OwnerTasks = ownerTasksPlugin.remote("tasks", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { overview: Overview, open: nullable(int()) },
	methods: {
		/** Hands one click to the producer, which owns the answers, the receipt and the delivery. */
		press: method(Press),
	},
});

/** What a device wants a notice for. `done`: for which agents that ended a turn. */
export const Wants = obj({ tasks: bool(), blocked: bool(), done: oneOf("off", "coordinators", "all") });

/** What a device wants a notice for. */
export type Wants = Static<typeof Wants>;

/** Whether a device wants some notice. */
export const wantsAny = ({ tasks, blocked, done }: Wants) => tasks || blocked || done !== "off";

/** The address of a browser's push service for one device. */
export const Endpoint = str({ min: 1, max: 2_048, pattern: "^https://" });

/** The notices of the caller's devices, for owners only. */
export const Notices = ownerTasksPlugin.remote("notices", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** The public key that a browser subscribes with. */
		publicKey: method(undefined, str()),
		/** What the caller's device wants; `null`: nothing is kept for it. */
		device: method(obj({ endpoint: Endpoint }), nullable(Wants)),
		/** Keeps what the caller's device wants; with nothing wanted, or without `keys`, the device is forgotten. */
		set: method(
			obj({
				endpoint: Endpoint,
				wants: Wants,
				keys: opt(obj({ p256dh: str({ max: 200 }), auth: str({ max: 100 }) })),
			}),
		),
	},
});
