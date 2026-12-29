// The addresses of the pictures and videos of a project. Each holds the sign-in of the person for a day, and ends with
// the server. So a page that stays open asks for new ones before that, and when its connection is back.

import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { type HeldProject, useOnline } from "./hold.ts";
import { FILE_BYTES_MAX } from "./own.ts";

/** An address is asked for again after this time. */
const RENEW_MS = 12 * 60 * 60 * 1000;

/** The page looks for old addresses this often, so one that is just too young waits an hour and not half a day. */
const LOOK_MS = RENEW_MS / 12;

/** The wait before the next try when no answer came: a server that just started can refuse the first question. */
const AGAIN_MS = 5_000;

type Known = { readonly url: string; readonly changed: number; readonly size: number; readonly at: number };

/** The address of each file by its path; `undefined` until the first answer. */
export function useAddresses(held: HeldProject): Readonly<Record<string, string>> | undefined {
	const { overlap } = useAction(held);
	const { disk, files } = held.data;
	const known = useRef(new Map<string, Known>());
	const [addresses, setAddresses] = useState<Readonly<Record<string, string>>>();
	const [renewed, setRenewed] = useState(0);
	const loaded = disk.kind !== "loading";
	const online = useOnline();

	/** Asks for what is missing. `false`: no answer came. A late one, when a newer question is out, does not count. */
	const ask = useEffectEvent(async (current: () => boolean): Promise<boolean> => {
		const shown = files.filter(({ size }) => size <= FILE_BYTES_MAX);
		const missing = shown.filter(({ file, changed, size }) => {
			const old = known.current.get(file);
			return old?.changed !== changed || old.size !== size || Date.now() - old.at > RENEW_MS;
		});
		if (missing.length > 0) {
			const answer = await overlap((ctx) => held.plain.addresses({ files: missing.map(({ file }) => file) }, ctx));
			if (!current()) return true;
			if (answer.kind === "failed") {
				setAddresses((now) => now ?? {});
				return false;
			}
			const urls = new Map(answer.value.map(({ file, url }) => [file, url]));
			// The time of the file makes a new address of the same name for a new content.
			for (const { file, changed, size } of missing)
				known.current.set(file, { url: `${urls.get(file)}&v=${changed}`, changed, size, at: Date.now() });
		}
		const found = shown.flatMap(({ file }) => {
			const one = known.current.get(file);
			return one === undefined ? [] : [[file, one.url] as const];
		});
		setAddresses(Object.fromEntries(found));
		return true;
	});

	// biome-ignore lint/correctness/useExhaustiveDependencies: `ask` reads the files; they say when to ask.
	useEffect(() => {
		// A server that starts again knows none of its addresses any more.
		if (!online) known.current.clear();
		if (!online || !loaded) return;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let current = true;
		const next = async () => {
			if (!(await ask(() => current)) && current) timer = setTimeout(next, AGAIN_MS);
		};
		void next();
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [loaded, files, renewed, online]);
	useEffect(() => {
		const timer = setInterval(() => setRenewed((times) => times + 1), LOOK_MS);
		return () => clearInterval(timer);
	}, []);
	return addresses;
}
