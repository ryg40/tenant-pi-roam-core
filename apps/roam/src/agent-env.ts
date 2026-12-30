// The environment of the programs that agents run in, made from the server's: without the variables that hold keys.

/** A copy of `env` without the variables `names`, which Windows (`win32`) finds in any case, as the server does there. */
export function withoutVariables(
	env: NodeJS.ProcessEnv,
	names: ReadonlySet<string>,
	platform: NodeJS.Platform,
): NodeJS.ProcessEnv {
	const known = (name: string) => (platform === "win32" ? name.toUpperCase() : name);
	const out = new Set([...names].map(known));
	return Object.fromEntries(Object.entries(env).filter(([name]) => !out.has(known(name))));
}
