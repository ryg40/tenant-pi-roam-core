// The page's texts.

import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import type { Counts, Why } from "./own.ts";
import { hcMachinesPlugin } from "./plugin.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const HOST_KEY =
	"SSH does not trust the key of that computer: the key is new here, or it changed. Compare it with the real one before you accept it.";
const HC_MISSING = "hc is not installed there.";

const WHY: Readonly<Record<Why, string>> = {
	unknown: "hc gave no answer. It is not known whether it happened. Look at the list.",
	"no-core": "Nothing happened: hc does not run on this computer.",
	refused: "hc refused it.",
	host: "This is no host name. Write a name, an address, or user@host:port, without spaces and options.",
	busy: "Another computer is being connected. Wait for its end.",
	login: "SSH wants a password or a code. This page never asks for one.",
	"host-key": HOST_KEY,
	"hc-missing": `${HC_MISSING} The command asks you before it copies hc there.`,
	incompatible: "The hc there does not fit to the one here. The command asks you before it copies hc there.",
	unreachable: "SSH does not reach that computer.",
	already: "This computer is in the list already, maybe with another name.",
	name: "hc does not take this name: use 1 to 32 of a-z, 0-9, - _ and . with a letter or a digit first.",
	taken: "Another machine has this name. Rename that one first.",
	gone: "This machine is no longer in the list.",
	changed: "Nothing happened: the machine changed since the page showed it. Close this and look at it again.",
};

/** The plugin's texts. */
export const messages = hcMachinesPlugin.messages({
	en: {
		title: "Machines",
		open: "Machines of hc",
		thisComputer: "This computer",
		unnamed: "No name",
		connected: "Connected",
		connecting: "Connecting…",
		"needs-login": "Needs a login",
		unreachable: "Not connected",
		awayFor: (state: string, time: string) => `${state} for ${time}`,
		ssh: (target: string) => `SSH: ${target}`,
		via: (command: string) => `Command: ${command}`,
		session: (name: string) => `session ${name}`,
		versionHere: (version: string) => `hc ${version}`,
		versionSame: (version: string) => `hc ${version}, as here`,
		versionOther: (version: string, here: string) => `hc ${version}, but ${here} here`,
		versionLast: (version: string, here: string) => `hc ${version} at the last connection, ${here} here`,
		counts: ({ terminals, agents }: Counts) =>
			`${terminals} ${terminals === 1 ? "terminal" : "terminals"}, ${agents} with an agent`,
		railTitle: "Hosts",
		railCounts: ({ terminals, agents }: Counts) =>
			`${agents} ${agents === 1 ? "agent" : "agents"} · ${terminals} ${terminals === 1 ? "terminal" : "terminals"}`,
		railOffline: "No connection to Pi",
		railUnavailable: "Not available",
		countsUnknown: "terminals not known now",
		awayLogin: "SSH wants a password or a code. Log in from a terminal.",
		awayHostKey: HOST_KEY,
		awayHcMissing: HC_MISSING,
		awayOther: (detail: string) =>
			detail === "" ? "hc gives no reason. It tries again by itself." : `${detail}. hc tries again by itself.`,
		alone: "hc knows no other computer yet.",
		run: "Run this in a terminal of this computer:",
		copy: "Copy the command",
		openTerminal: "Open a terminal",
		more: (name: string) => `Actions for ${name}`,
		name: "Name here",
		save: "Save the name",
		forget: "Forget this machine",
		forgetTitle: (name: string) => `Forget ${name}?`,
		forgetText: (name: string) =>
			`hc here ends its connection to ${name} and no longer lists it. The terminals there keep running. Links to them from here stop working until you connect it again.`,
		forgetAct: "Forget",
		connect: "Connect a machine",
		connectAct: "Connect",
		host: "Host",
		hostFrom: "From the SSH configuration of the Pi's account",
		choose: "Choose",
		otherHost: "Another host…",
		typeHost: "Host name",
		hostHint: "user@host",
		noHosts: "The SSH configuration names no host that is not in the list.",
		hostsFailed: "The SSH configuration could not be read. Write the host name.",
		badHost: WHY.host,
		does: (host: string) =>
			`hc on this computer runs ssh ${host === "" ? "to the host" : host} and starts hc there when it does not run. It copies no program there: hc must be installed there. After that, hc keeps the connection and connects again after a loss, and the window of hc shows the machine too.`,
		trying: (host: string) => `Connecting ${host}`,
		tryingFor: (seconds: number) =>
			`${seconds} s. hc logs in with SSH and looks for hc there. It gives up after about 20 seconds.`,
		failed: (host: string, time: string) => `${host} was not connected (${time} ago)`,
		done: (name: string) => `${name} is connected.`,
		detail: (detail: string) => `hc says: ${detail}`,
		dismiss: "Close",
		refusal: (why: Why) => WHY[why],
		reading: "Reading the machines…",
		pageOffline: "No connection to Pi. The list comes back with the connection.",
		lost: "No link to hc on this computer",
		lostSince: (time: string) => `Lost ${time} ago. The list comes back with the link.`,
		"no-core": "hc does not run here. Open the window of hc to start it.",
		ended: "hc ended the link.",
		silent: "hc does not answer.",
		protocol: "hc gave an answer that this plugin cannot read.",
		/** How long, in the largest two units. */
		time: (ms: number) => {
			if (ms < MINUTE) return "<1m";
			if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
			if (ms < DAY) return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MINUTE)}m`;
			return `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / HOUR)}h`;
		},
	},
});

/** Says the plugin's texts in the reader's language. */
export type Words = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;
