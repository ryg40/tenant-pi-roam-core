// Ids and keys that go into the address of a request. Another form than theirs could lead to another address (`..`), so it
// fails before anything is sent.

import { Failure } from "./failure.ts";

const NUMBER = /^[0-9]{1,20}$/;
const KEY = /^[A-Z][A-Z0-9_]*-[0-9]+$/;

/** `id`, when it is one of Jira's: digits only. */
export function numberId(id: string): string {
	if (!NUMBER.test(id)) throw new Failure("gone");
	return id;
}

/** The address of the ticket `key`, when that is the key of one. */
export function issuePath(key: string): string {
	if (!KEY.test(key)) throw new Failure("gone");
	return `issue/${key}`;
}
