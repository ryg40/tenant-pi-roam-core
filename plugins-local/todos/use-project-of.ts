// The project of a folder, asked of the server until it says it.

import { useAction } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import { type HeldTodos, useOnline } from "./hold.ts";

/**
 * The project of `folder` on `machine` (`null`: the computer of the Pi); `undefined` until the server said it. A call
 * that failed goes again when the connection returns. Give the component a `key` of the two.
 */
export function useProjectOf(held: HeldTodos, folder: string, machine: string | null) {
	const action = useAction(held);
	const online = useOnline();
	const [project, setProject] = useState<string>();
	const ask = useEffectEvent(() => action.overlap((ctx) => held.plain.projectOf({ folder, machine }, ctx)));
	const known = project !== undefined;
	useEffect(() => {
		if (!online || known) return;
		let current = true;
		void ask().then((answer) => {
			if (current && answer.kind === "done") setProject(answer.value);
		});
		return () => {
			current = false;
		};
	}, [online, known]);
	return { project, error: action.error };
}
