// The names of files that hold secrets: such a file is named on the page and never shown.

/** Folders whose whole content counts as secret. */
const FOLDERS = new Set([
	".git",
	".ssh",
	".gnupg",
	".aws",
	".azure",
	".kube",
	".docker",
	".password-store",
	".secrets",
]);

/** Whole names, in lower case. */
const NAMES = new Set([
	".envrc",
	".netrc",
	"_netrc",
	".npmrc",
	".yarnrc.yml",
	".pypirc",
	".pgpass",
	".my.cnf",
	".git-credentials",
	".htpasswd",
	".dockercfg",
	".vault-token",
	".vault_pass",
	".bash_history",
	".zsh_history",
	"auth.json",
	"credentials",
	"kubeconfig",
	"token.json",
	"shadow",
	"gshadow",
]);

/** The ends of the name of a copy: it holds what the file without them holds. */
const COPY_ENDS = [".bak", ".old", ".backup", "~"];

/** `.env`, `.env.local`, `.envrc.local`, `prod.env`; not the examples that a repository gives. */
const ENV = /^(?:.*\.)?env(?:\..+)?$|^\.env(?:[-_]|rc\.).+$/;
const EXAMPLE = /\.(?:example|sample|template|dist|defaults?|schema)$/;

/** Names that say what they hold: a private key, a key store, a file of secrets. */
const HOLDS = [
	/^id_(?:rsa|dsa|ecdsa|ed25519)(?:[._-].*)?(?<!\.pub)$/,
	/^ssh_host_.*key$/,
	/^\.?credentials\.(?:json|ya?ml|toml|ini)$/,
	/\.(?:pem|key|p12|pfx|p8|jks|keystore|kdbx|ppk|gpg|age|agekey|tfstate|tfvars)$/,
	/^(?:client_?)?secrets?(?:[._-].*)?\.(?:json|ya?ml|toml|ini|txt|conf|env)$/,
	/^service[-_]?account.*\.json$/,
];

/** Whether the path `path` (with `/` between its parts) names secrets, by its own name or by a folder in it. */
export function isSecret(path: string): boolean {
	const parts = path.toLowerCase().split("/");
	const name = withoutCopyEnds(parts.at(-1) ?? "");
	if (parts.some((part) => FOLDERS.has(part)) || FOLDERS.has(name) || NAMES.has(name)) return true;
	return (ENV.test(name) && name.includes(".env") && !EXAMPLE.test(name)) || HOLDS.some((form) => form.test(name));
}

/** `name` without each `COPY_ENDS` at its end. */
function withoutCopyEnds(name: string): string {
	let end = name.length;
	for (;;) {
		const found = COPY_ENDS.find((copy) => name.endsWith(copy, end));
		if (found === undefined) return name.slice(0, end);
		end -= found.length;
	}
}

/** Whether `path` is or lies in a hidden folder or file of the system (`.config`, `.bashrc`). */
export function isDotted(path: string): boolean {
	return path.split("/").some((part) => part.startsWith("."));
}
