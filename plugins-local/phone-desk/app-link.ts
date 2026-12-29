// The page of a sign-in link on an Android phone: it offers the phone app and the browser, and uses nothing up itself.
// The page of the sign-in plugin posts the secret as soon as it loads. A browser cannot tell a page whether an app is
// installed, so here the owner chooses first. Every other request gets the page of the sign-in plugin, unchanged.
// The router takes this exact path before the `/_pi-roam/sign-in/*` of the sign-in plugin.

import { contribute, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { Http, type HttpRequest } from "@earendil-works/pi-roam/v1/server";
import { SIGN_IN_PREFIX, SignInProviders } from "@earendil-works/pi-roam/v1/server/sign-in";
import { phoneDeskPlugin } from "./plugin.ts";

/** The provider of the links of "Sign in another device". */
const LINK = "link";

/** The page that such a link opens. */
export const LINK_PAGE = `${SIGN_IN_PREFIX}${LINK}/`;

/** The package of the phone app: the only receiver of the secret. */
const APP_PACKAGE = "dev.tenant.roam";

/** Puts the choice before the page of the sign-in plugin on `host`. */
export function serveAppLink(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, phoneDeskPlugin.id("app-link"), (self) => {
		const providers = self.registry(SignInProviders);
		self.contribute(Http, {
			routes: {
				[`GET ${LINK_PAGE}`]: {
					public: true,
					handler: async (request, ctx) => {
						if (offersApp(request)) return { kind: "html", body: appLinkPage(request.nonce) };
						const page = providers.value.get(LINK)?.routes["GET /"];
						return page === undefined ? { kind: "error", status: 404 } : page(request, ctx);
					},
				},
			},
		});
	});
}

/** Whether `request` is of an Android browser that did not choose the browser yet. The app takes only https links. */
function offersApp(request: HttpRequest): boolean {
	return (
		/\bAndroid\b/.test(request.headers.get("user-agent") ?? "") &&
		request.origin.startsWith("https://") &&
		!request.query.has("browser")
	);
}

/**
 * The page with the choice. Its script takes the secret out of the address and puts it into two links: an `intent:`
 * address for the package of the app only, and the page of the sign-in plugin (`?browser`). The secret is an extra of
 * the intent and not in its address, because Android can write the address of an intent into its log. A browser that
 * cannot open the app comes back here (`?noapp`) without having posted the secret.
 */
export function appLinkPage(nonce: string): string {
	return [
		"<!doctype html>",
		'<html lang="en">',
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width, initial-scale=1">',
		"<title>Pi Roam</title>",
		...["/fonts/elanor/niphra-sans.css", "/tokens.css", "link.css"].map(
			(href) => `<link rel="stylesheet" href="${href}">`,
		),
		"<main>",
		"<noscript><p>Turn on JavaScript to use this sign-in link. You can also copy the link from the address bar and paste it in the Pi Roam app.</p></noscript>",
		"<p id=status hidden></p>",
		"<div id=choice hidden>",
		'<a id=open href="">Open in the Pi Roam app</a>',
		'<p><a id=browser href="">Sign in in this browser</a></p>',
		"</div>",
		"</main>",
		`<script nonce="${nonce}">`,
		`const page = ${JSON.stringify(LINK_PAGE)};`,
		"const token = location.hash.slice(1);",
		"const noApp = new URLSearchParams(location.search).has('noapp');",
		"const status = document.getElementById('status');",
		"history.replaceState(null, '', page);",
		// Another link in the same tab changes only the part after "#", which loads no page.
		"addEventListener('hashchange', () => location.reload());",
		"if (token !== '') {",
		"  const link = location.origin + page + '#' + token;",
		"  const back = location.origin + page + '?noapp#' + token;",
		"  document.getElementById('open').href = 'intent://' + location.host + page + '#Intent;scheme=https;' +",
		`    'action=android.intent.action.VIEW;package=${APP_PACKAGE};' +`,
		"    'S.android.intent.extra.TEXT=' + encodeURIComponent(link) + ';' +",
		"    'S.browser_fallback_url=' + encodeURIComponent(back) + ';end';",
		"  const browser = document.getElementById('browser');",
		"  browser.href = page + '?browser#' + token;",
		"  browser.style.cssText = 'display:flex;align-items:center;justify-content:center;min-block-size:48px;color:inherit';",
		"  status.textContent = noApp",
		"    ? 'The app did not open. Check that it is installed on this phone, or try signing in in this browser.'",
		"    : 'This link signs in one time. Where do you want to use it?';",
		"  status.hidden = false;",
		"  document.getElementById('choice').hidden = false;",
		"} else {",
		"  status.textContent = 'Open the sign-in link again: this page no longer has it.';",
		"  status.hidden = false;",
		"}",
		"</script>",
	].join("\n");
}
