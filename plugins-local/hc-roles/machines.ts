// The names of spaces and terminals of more machines than this one: a space or a terminal of another machine has the
// machine's name and a slash before its own name there, as in hc and in Herdr. This machine is `""`.

/** The machine of a space or a terminal. */
export function machineOf(name: string): string {
	const slash = name.indexOf("/");
	return slash < 0 ? "" : name.slice(0, slash);
}

/** What the machine itself calls a space or a terminal. */
export const nameThere = (name: string) => name.slice(name.indexOf("/") + 1);

/** What this machine calls the space or terminal `name` of `machine`. */
export const nameHere = (machine: string, name: string) => (machine === "" ? name : `${machine}/${name}`);
