// What a text in a terminal points to. The output of a program is not trusted: only `http` and `https` go to the
// browser, and never a target that its text hides.
// Twin: apps/roam/plugins/terminals/link-target.ts (web addresses only).

/** Why a link does not open: another kind of address, or a text that names another host than the address. */
export type Refusal = "kind" | "host";

/** A web address, as the browser will open it, or a target that does not open, in characters that show. */
export type WebLink =
	| { readonly kind: "web"; readonly href: string }
	| { readonly kind: "refused"; readonly target: string; readonly why: Refusal };

/** A piece of a text: where it starts, and what it says. */
export type Piece = { readonly start: number; readonly text: string };

/** The longest address that opens. */
export const ADDRESS_MAX = 4096;

/** The most of a refused address that shows. */
const REFUSED_MAX = 200;

/** Control and format characters (also those that turn the direction of a text), and spaces: the URL parser drops some. */
const UNSEEN = /[\p{C}\p{Z}]/u;

/** `address` as a link; a target with a user name counts as one that hides its host (`https://bank.example@evil.example`). */
export function webLink(address: string): WebLink {
	const url = UNSEEN.test(address) || address.length > ADDRESS_MAX ? null : URL.parse(address);
	if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) return refused(address, "kind");
	if (url.username !== "" || url.password !== "") return refused(address, "host");
	return { kind: "web", href: url.href };
}

/** The target `address` that a program gave to its text `shown` (OSC 8). */
export function markedLink(address: string, shown: string): WebLink {
	const link = webLink(address);
	return link.kind === "web" && namesAnother(shown, new URL(link.href)) ? refused(address, "host") : link;
}

function refused(address: string, why: Refusal): WebLink {
	const target = address.slice(0, REFUSED_MAX).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "\u{fffd}");
	return { kind: "refused", target, why };
}

/** The host of an address with a scheme, anywhere in a text. */
const SCHEMED = /:\/\/(?:[^\s/?#]*@)?([\p{L}\p{M}\p{N}_.-]+)/gu;

/** The host of an address without a scheme, and what is behind it. */
const BARE = /^(localhost|\d{1,3}(?:\.\d{1,3}){3}|(?:[\p{L}\p{M}\p{N}_-]+\.)+\p{L}{2,})(?=$|[:/?#])(.*)$/iu;

/** Top-level domains that a text can name without a scheme. A longer list finds the names of methods. */
const DOMAINS =
	/\.(?:\p{L}{2}|com|org|net|edu|gov|mil|int|biz|info|dev|app|cloud|site|online|shop|xyz|example|local)$/iu;

/** Endings of files among them. */
const FILE = /\.(?:cc|cs|db|go|gz|hs|js|kt|md|py|rb|rs|sh|tf|ts|xz)$/i;

/** Whether `shown` has an address with a scheme, or is as a whole a host or an address without one, that is not at the host of `url`. */
function namesAnother(shown: string, url: URL): boolean {
	// As the parser reads a host: characters without a form are dropped, and other full stops are a dot.
	const text = shown
		.normalize("NFKC")
		.replace(/[\p{Cf}\p{DI}]/gu, "")
		.replaceAll("\u3002", ".");
	const hosts = [...text.matchAll(SCHEMED)].map(([, host]) => host!);
	const words = text.split(/[\s"'`<>()[\]{},;|]+/).filter((word) => /[\p{L}\p{N}]/u.test(word));
	if (hosts.length === 0 && words.length === 1) {
		const word = withoutEnd(words[0]!.replace(/^[^\p{L}\p{N}]+/u, ""), ".:!?*_");
		const [, name, rest] = BARE.exec(word) ?? [];
		if (name !== undefined && isHost(name, rest!, url)) hosts.push(name);
	}
	return hosts.some((host) => {
		const name = withoutEnd(host, "._-");
		return name !== "" && withoutWww(URL.parse(`http://${name}`)?.hostname) !== withoutWww(url.hostname);
	});
}

/** Whether `name`, with `rest` behind it, is a host, and not the name of a file or a version that `url` leads to. */
function isHost(name: string, rest: string, url: URL): boolean {
	if (/\d$/.test(name)) return !url.pathname.includes(name);
	if (name.toLowerCase() === "localhost") return true;
	return DOMAINS.test(name) && (!FILE.test(name) || /^www\./i.test(name) || rest.includes("/"));
}

/** `text` without the characters of `signs` at its end. */
function withoutEnd(text: string, signs: string): string {
	let end = text.length;
	while (end > 0 && signs.includes(text[end - 1]!)) end--;
	return text.slice(0, end);
}

function withoutWww(host: string | undefined): string | undefined {
	return host?.replace(/^www\./, "");
}

/** Ghostty's pattern for an address in a text, for the two schemes that open. Each character has one way to match. */
const ADDRESS = /https?:\/\/(?:[\p{L}\p{N}_\-.~:/?#@!$&*+,;=%]|[([][\p{L}\p{N}_:]*[)\]])+(?<![,.])/giu;

/** The web address in `text` that covers the place `at`. */
export function addressAt(text: string, at: number): Piece | undefined {
	for (const { 0: found, index } of text.matchAll(ADDRESS))
		if (index <= at && at < index + found.length) return { start: index, text: found };
	return undefined;
}

/** What ends a word: spaces, quotes, and the lines of tables and boxes. */
const WORD = /[^\s"'`<>|\u2500-\u259f]+/gu;

/** What a path is made of when punctuation is around it. */
const PLAIN = /[\p{L}\p{N}_\-./~@+%#:]+/gu;

/** The words in `text` over the place `at` that can be the name of a file, the longest first. The server knows the files. */
export function namesAt(text: string, at: number): readonly Piece[] {
	const names: Piece[] = [];
	for (const pattern of [WORD, PLAIN]) {
		for (const { 0: word, index } of text.matchAll(pattern)) {
			if (index > at || at >= index + word.length) continue;
			const trimmed = withoutEnd(word, ",;:.!?");
			if (/[./]/.test(trimmed) && /[\p{L}\p{N}]/u.test(trimmed) && !names.some((name) => name.text === trimmed))
				names.push({ start: index, text: trimmed });
		}
	}
	return names;
}
