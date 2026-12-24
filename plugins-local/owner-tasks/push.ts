// Web Push with Node's own crypto: the message encrypted for one browser (RFC 8291, `aes128gcm` of RFC 8188), and this
// Pi's signature for the push service (RFC 8292). Pi Roam has no sender of its own.

import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto";
import { type Context, obj, type Static, str } from "@earendil-works/pi-roam/v1";

/** The key pair that a push service knows this Pi by: P-256, base64url, the public point uncompressed. */
export const PushKeys = obj({ publicKey: str(), privateKey: str() });

/** The key pair that a push service knows this Pi by. */
export type PushKeys = Static<typeof PushKeys>;

/** A browser that a push goes to. */
export type Browser = { readonly endpoint: string; readonly keys: { readonly p256dh: string; readonly auth: string } };

/** The push service of Safari, and of each browser on an iPhone or iPad. */
const APPLE = /\.push\.apple\.com$/;

/**
 * The push services of the browsers. The address of a push comes from a page, so without this list a page could make
 * the server call any address.
 */
const SERVICES = [
	/^fcm\.googleapis\.com$/,
	/^updates\.push\.services\.mozilla\.com$/,
	APPLE,
	/\.notify\.windows\.com$/,
];

/** A contact that a push service asks for (RFC 8292). A general one: nothing of the owner goes there. */
const CONTACT = "mailto:pi-roam@example.com";

const CURVE = "prime256v1";
const TOKEN_S = 12 * 60 * 60;
/** How long the service keeps a push for a device that is off: a later one says nothing new. */
const TTL_S = 60 * 60;
const SEND_MS = 10_000;
const RECORD = 4096;

/** A new key pair. */
export function newKeyPair(): PushKeys {
	const pair = createECDH(CURVE);
	pair.generateKeys();
	return { publicKey: pair.getPublicKey("base64url"), privateKey: pair.getPrivateKey("base64url") };
}

/** Whether `endpoint` is an address of a browser's push service. */
export function isPushService(endpoint: string): boolean {
	const url = URL.parse(endpoint);
	return (
		url !== null &&
		url.protocol === "https:" &&
		url.port === "" &&
		url.username === "" &&
		SERVICES.some((service) => service.test(url.hostname))
	);
}

/** Whether each push to `endpoint` must show a notice: Safari takes the permission away after some that show none. */
export function mustShow(endpoint: string): boolean {
	return APPLE.test(new URL(endpoint).hostname);
}

/** Whether `keys` can encrypt: a point of the curve, and a secret of 16 bytes. */
export function areBrowserKeys({ p256dh, auth }: Browser["keys"]): boolean {
	try {
		encrypted("", { p256dh, auth });
		return Buffer.from(auth, "base64url").length === 16;
	} catch {
		return false;
	}
}

/**
 * Sends `payload` to `browser`. `gone`: its subscription ended. Throws when the service cannot be reached or refuses.
 */
export async function push(browser: Browser, payload: string, keys: PushKeys, ctx: Context): Promise<"sent" | "gone"> {
	const limit = AbortSignal.timeout(SEND_MS);
	const answer = await fetch(browser.endpoint, {
		method: "POST",
		redirect: "error",
		signal: ctx.abortSignal === undefined ? limit : AbortSignal.any([ctx.abortSignal, limit]),
		headers: {
			Authorization: `vapid t=${token(new URL(browser.endpoint).origin, keys)}, k=${keys.publicKey}`,
			"Content-Encoding": "aes128gcm",
			"Content-Type": "application/octet-stream",
			TTL: String(TTL_S),
			Urgency: "high",
		},
		body: encrypted(payload, browser.keys),
	});
	await answer.body?.cancel();
	if (answer.status === 404 || answer.status === 410) return "gone";
	// The address of a subscription is a secret of its browser: the error names the service alone.
	if (!answer.ok) throw new Error(`${new URL(browser.endpoint).hostname} answered ${answer.status}`);
	return "sent";
}

/** The body of a push: the header with the salt and the sender's key of this one message, then its one record. */
function encrypted(payload: string, { p256dh, auth }: Browser["keys"]): Buffer<ArrayBuffer> {
	const theirs = Buffer.from(p256dh, "base64url");
	const pair = createECDH(CURVE);
	const ours = pair.generateKeys();
	const salt = randomBytes(16);
	const info = Buffer.concat([Buffer.from("WebPush: info\0"), theirs, ours]);
	const secret = derived(pair.computeSecret(theirs), Buffer.from(auth, "base64url"), info, 32);
	const key = derived(secret, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
	const nonce = derived(secret, salt, Buffer.from("Content-Encoding: nonce\0"), 12);
	const cipher = createCipheriv("aes-128-gcm", key, nonce);
	const size = Buffer.alloc(4);
	size.writeUInt32BE(RECORD);
	return Buffer.concat([
		salt,
		size,
		Buffer.from([ours.length]),
		ours,
		cipher.update(payload),
		// The mark of the last record.
		cipher.update(Buffer.from([2])),
		cipher.final(),
		cipher.getAuthTag(),
	]);
}

function derived(secret: Buffer, salt: Buffer, info: Buffer, length: number): Buffer {
	return Buffer.from(hkdfSync("sha256", secret, salt, info, length));
}

/** The signed token for one push service. */
function token(audience: string, { publicKey, privateKey }: PushKeys): string {
	const point = Buffer.from(publicKey, "base64url");
	const key = createPrivateKey({
		format: "jwk",
		key: {
			kty: "EC",
			crv: "P-256",
			x: point.subarray(1, 33).toString("base64url"),
			y: point.subarray(33).toString("base64url"),
			d: privateKey,
		},
	});
	const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
	const claims = { aud: audience, exp: Math.floor(Date.now() / 1000) + TOKEN_S, sub: CONTACT };
	const signed = `${part({ typ: "JWT", alg: "ES256" })}.${part(claims)}`;
	return `${signed}.${sign("sha256", Buffer.from(signed), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
