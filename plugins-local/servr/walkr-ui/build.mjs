// biome-ignore-all lint/suspicious/noTemplateCurlyInString: exact Walkr source patches contain template expressions
// Builds `walkr-ui.mjs` from Walkr's own page (`packages/walkr/src/`): its HTML, styles, code-split ES modules
// (`app.js`, lazy `feedback.js`, lazy `compare-a2ui.js`, and shared chunk) and protocol number.
//
//   node plugins-local/servr/walkr-ui/build.mjs <folder packages/walkr of tenant-pi> [--check]
//
// Needs `npm ci` at the repo root (esbuild). `--check` writes nothing and fails if `walkr-ui.mjs` is stale.
// Every Walkr source change uses exact-text replacement (must match once) and every patched Walkr file is checked
// against a short named allow-list so upstream changes fail loudly.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build, transformSync } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const [walkr, mode] = process.argv.slice(2);
if (walkr === undefined || (mode !== undefined && mode !== "--check")) {
	console.error("usage: node plugins-local/servr/walkr-ui/build.mjs <packages/walkr> [--check]");
	process.exit(2);
}

const walkrRoot = resolve(walkr);
const walkrSrc = join(walkrRoot, "src");
const FRAME_CAP = "0".repeat(64);
const used = new Map();

const readWalkr = (name) => {
	const path = join(walkrSrc, name);
	const text = readFileSync(path, "utf8");
	used.set(relative(walkrRoot, path), text);
	return text;
};

const changed = (name, text, changes) =>
	changes.reduce((now, [from, to]) => {
		const parts = now.split(from);
		if (parts.length !== 2) throw new Error(`${name}: ${parts.length - 1} places instead of 1 for:\n${from}`);
		return parts.join(to);
	}, text);

const reconcileCustomPick = /^export const CUSTOM_PICK = ("[^"]+");$/m.exec(
	readFileSync(join(here, "src/reconcile.ts"), "utf8"),
)?.[1];
if (reconcileCustomPick === undefined) throw new Error("reconcile.ts: CUSTOM_PICK not found");

/** Exact `/_walkr/` strings allowed in code after patching (API bases and frame placeholders, never asset files). */
const ALLOWED_WALKR_URLS = new Set([
	"/_walkr/compare/api",
	"/_walkr/feedback/api",
	`/_walkr/compare/o/${FRAME_CAP}`,
	`/_walkr/feedback/o/${FRAME_CAP}`,
]);

/** Expected `setAttribute("sandbox", ...)` calls per file after stripping comments. */
const ALLOWED_SANDBOX = {
	"compare.js": ['setAttribute("sandbox", "allow-same-origin")'],
	"a2ui.js": ['setAttribute("sandbox", "")', 'setAttribute("sandbox", sameOrigin ? "allow-same-origin" : "")'],
};

/** Known pattern matches left in dead code after patching; any other match fails the build. */
const ALLOWED_MATCHES = { "compare.js": { "win.location": 2 }, "theme.js": { localStorage: 2 } };

const GUARD_PATTERNS = [
	[".src =", /\.src\s*=/g],
	["win.history.", /\bwin\.history\./g],
	["localStorage", /\blocalStorage\b/g],
	["sessionStorage", /\bsessionStorage\b/g],
	["win.location", /\bwin\.location\b/g],
	["fetch(url)", /\bfetch\s*\([^)]*["'`](?:https?:)?\/\//gi],
	["allow-scripts", /allow-scripts/gi],
	["allow-forms", /allow-forms/gi],
	["allow-popups", /allow-popups/gi],
];

const stripComments = (name, text) =>
	name.endsWith(".html")
		? text.replaceAll(/<!--[\s\S]*?-->/g, "")
		: transformSync(text, { loader: name.endsWith(".css") ? "css" : "js", legalComments: "none" }).code;

/** Stops the build when a patched Walkr file has an unexpected URL, storage/history/frame/fetch call, sandbox list, or sentinel. */
function checkPatched(name, text) {
	if (name.endsWith(".html") && /<!--walkr-[^>]*-->/.test(text)) throw new Error(`${name}: leftover walkr sentinel`);
	const code = stripComments(name, text);
	const allowed = ALLOWED_MATCHES[name] ?? {};
	for (const [label, pattern] of GUARD_PATTERNS) {
		const count = [...code.matchAll(pattern)].length;
		if (count !== (allowed[label] ?? 0))
			throw new Error(`${name}: expected ${allowed[label] ?? 0} ${label}, found ${count}`);
	}
	const sandboxes = [...code.matchAll(/setAttribute\s*\(\s*["'`]sandbox["'`]\s*,[^)]*\)/g)].map((m) => m[0]);
	const expected = ALLOWED_SANDBOX[name] ?? [];
	if (sandboxes.length !== expected.length || sandboxes.some((line, i) => line !== expected[i])) {
		throw new Error(`${name}: unexpected sandbox list: ${JSON.stringify(sandboxes)}`);
	}
	for (const [url] of code.matchAll(/\/_walkr\/[^\s"'`)]*/g)) {
		if (!ALLOWED_WALKR_URLS.has(url)) throw new Error(`${name}: unexpected /_walkr/ address: ${url}`);
	}
	if (name === "feedback.js") {
		const m = /^const CUSTOM_PICK = ([^;]+);$/m.exec(code);
		if (m?.[1] !== reconcileCustomPick) throw new Error(`feedback.js: CUSTOM_PICK is ${m?.[1] ?? "missing"}`);
	}
}

const pathsJs = readWalkr("paths.js");
checkPatched("paths.js", pathsJs);
const protocolMatch = /^export const SERVER_PROTOCOL = (\d+);$/m.exec(pathsJs);
if (protocolMatch === null) throw new Error("paths.js: SERVER_PROTOCOL not found");
const protocol = Number(protocolMatch[1]);

const GUIDE_TEMPLATE =
	'<template data-guide="compare">' +
	"<p>Launch name: <code>walkr-compare</code>. An agent starts a session with <code>walkr-compare create</code> and 2 to 4 prepared options.</p>" +
	"<p><code>walkr-compare open</code> prints the private URL of this page. You pick one option, comment and submit here.</p>" +
	"</template>";

const COMPARE_JS_CHANGES = [
	[
		'import { createSessionPreview } from "./compare-a2ui.js";',
		'import { frameUrlMatchesSrcdoc, setDrawnView, showPage, shownPageOf } from "roam:show-page";\nconst createSessionPreview = null;',
	],
	[
		"export function bootCompare(win, { fetch: fetchImpl = win.fetch.bind(win), refreshMs = 2000, feedbackModule = FEEDBACK_MODULE, previewModule = null, onChrome = null } = {}) {",
		"export function bootCompare(win, { fetch: fetchImpl = win.fetch.bind(win), refreshMs = 2000, feedbackModule = FEEDBACK_MODULE, previewModule = null, onChrome = null, roam } = {}) {",
	],
	[
		"  const stored = (key, fallback = null) => { try { return win.localStorage.getItem(`walkr-compare:${key}`) ?? fallback; } catch { return fallback; } };\n  const store = (key, value) => { try { value === null ? win.localStorage.removeItem(`walkr-compare:${key}`) : win.localStorage.setItem(`walkr-compare:${key}`, value); } catch {} };\n  // A browser policy can make the localStorage getter throw. The zoom then keeps no preference.\n  const storage = () => { try { return win.localStorage; } catch { return null; } };",
		"  const storage = () => roam.store.local;\n  const stored = (key, fallback = null) => storage().getItem(`walkr-compare:${key}`) ?? fallback;\n  const store = (key, value) => { try { value === null ? storage().removeItem(`walkr-compare:${key}`) : storage().setItem(`walkr-compare:${key}`, value); } catch {} };",
	],
	[
		'  let renderer = forced() ?? (stored("renderer") === "a2ui" ? "a2ui" : "current");\n  const address = (id, explicit) => {\n    const fragment = `${id ?? ""}${explicit ? `;renderer=${renderer}` : ""}`;\n    win.history.replaceState(null, "", fragment ? `#${fragment}` : win.location.pathname);\n  };',
		'  let renderer = stored("renderer") === "a2ui" ? "a2ui" : "current";\n  const initialPlace = roam.place.initial();\n  const address = () => {};',
	],
	[
		"  let sessions = [], selected = hashId(), view = null,",
		"  let sessions = [], selected = initialPlace.selected, view = null,",
	],
	[
		'  let archived = [], archivedLoaded = false, archiveView = false, query = "",',
		'  let archived = [], archivedLoaded = false, archiveView = initialPlace.archiveView, query = "",',
	],
	[
		'  const readStoredPending = () => { try { return JSON.parse(stored("pending", "null")); } catch { return null; } };\n  // A request that is not confirmed yet, also from an earlier load of the page: a retry sends it unchanged.\n  let pending = readStoredPending();\n  // A legacy rating request has no route now. The restore drops it and keeps each other request.\n  if (pending?.op === "rate") { pending = null; store("pending", null); }',
		'  const readStoredPending = (id = selected) => roam.pending.read(id);\n  let pending = readStoredPending(selected);\n  if (pending?.op === "rate") { roam.pending.remove(pending); pending = null; }',
	],
	[
		'  const newDraft = (sessionId) => {\n    const sent = (pending?.op === "submit" && pending.sessionId === sessionId ? pending.body : null) ?? {};',
		'  const newDraft = (sessionId) => {\n    const pendingSubmit = pending?.op === "submit" && pending.sessionId === sessionId ? pending.body : null;\n    if (!pendingSubmit) { const saved = roam.drafts.restore(sessionId, FROM_FEEDBACK, FEEDBACK_ROUND); if (saved) return saved; }\n    const sent = pendingSubmit ?? {};',
	],
	['const FEEDBACK_CSS = "/_walkr/compare/feedback.css";', 'const FEEDBACK_CSS = "feedback.css";'],
	[
		"        pickrRefresh: () => { drawPickrLists(); drawPickrOverlays(); },\n      });",
		"        pickrRefresh: () => { drawPickrLists(); drawPickrOverlays(); },\n        reportStorage: (ok) => flow.reportStorage(ok),\n        roam,\n      });",
	],
	[
		'  function setPending(value) {\n    pending = value;\n    store("pending", value ? JSON.stringify(value) : null);\n  }\n\n  function clearPending(item) {\n    pending = null;\n    if (samePendingAction(readStoredPending(), item)) store("pending", null);\n  }',
		'  function setPending(value) { flow.reportStorage(roam.pending.save(value)); if (value.sessionId === selected) pending = value; }\n  function clearPending(item) { roam.pending.remove(item); if (samePendingAction(pending, item)) pending = roam.pending.read(selected); }\n  const touchDraft = () => { if (view && view.status === "open" && !busy && !pending) roam.drafts.touch(selected, draft); };',
	],
	[
		'    $("alert").hidden = !error && !pending;\n    $("alertText").textContent = error || (pending ? "A request is not confirmed. Retry the same request." : "");\n    $("resolve").hidden = !pending;',
		'    const text = flow.alertText();\n    $("alert").hidden = !text;\n    $("alertText").textContent = text;\n    $("resolve").hidden = true;',
	],
	[
		`  // Submit, Expand and Respond. An answer that does not prove the result stays saved for an exact retry.
  async function send(item) {
    readGeneration += 1;
    setPending(item);
    busy = true; error = ""; render();
    try {
      const answer = item.mode === "feedback"
        ? await feedbackCall(\`/sessions/\${item.sessionId}/\${item.op}\`, { method: "POST", body: JSON.stringify(item.body) })
        : await call(\`/sessions/\${item.sessionId}/\${item.op}\`, { method: "POST", body: JSON.stringify(item.body) });
      // Only an answer for this session with a result proves the save. Any other answer keeps the request for a retry.
      if (answer?.view?.sessionId !== item.sessionId || !answer.result) throw Object.assign(new Error("The server answer did not confirm the save."), { code: "MALFORMED" });
      clearPending(item);
      if (item.mode === "feedback" && !feedbackUi) await ensureFeedbackUi().catch(() => null);
      if (item.mode === "feedback" && item.op === "respond" && item.body?.note && answer.result.outcome === "submitted") {
        feedbackUi?.noteDelivered(item.sessionId);
      }
      if (item.sessionId === selected) {
        if (item.mode === "feedback") {
          feedbackView = answer.view;
          loaded = \`feedback:\${feedbackView.sessionId}/\${feedbackView.updatedAt}/\${feedbackView.revision}/\${feedbackView.isNew}\`;
        } else {
          view = answer.view;
          loaded = \`\${view.sessionId}/\${view.revision}\`;
        }
      }
      if (answer.result.outcome === "already-submitted") error = "This session was already submitted. The first result is kept.";
    } catch (failure) {
      if (NOT_SAVED.has(failure.code)) clearPending(item);
      if (failure.code === "STALE_ROUND") {
        loaded = "";
        error = \`\${failure.message} Loaded the latest round.\`;
      } else {
        error = NOT_SAVED.has(failure.code) ? failure.message : \`Not confirmed: \${failure.message} Retry the same request; do not start a new one.\`;
      }
    } finally { busy = false; await load(); }
  }`,
		`  const flow = roam.createCompareFlow({
    isClosed: () => closed, getSelected: () => selected,
    titleOf: (id) => (view?.sessionId === id ? view.title : feedbackView?.sessionId === id ? feedbackView.title : [...sessions, ...archived].find((row) => row.ref === id)?.title) ?? "",
    getView: () => view, setView: (v) => { view = v; },
    getFeedbackView: () => feedbackView, setFeedbackView: (v) => { feedbackView = v; },
    setRecord: (r) => { record = r; }, setLoaded: (v) => { loaded = v; },
    getDraft: () => draft, resetDraft: () => { draft = { pick: null, comments: {}, pickr: [], note: "", none: false, next: FROM_FEEDBACK, chose: false }; },
    getPending: () => pending, setPending, clearPending,
    getBusy: () => busy, setBusy: (v) => { busy = v; },
    getError: () => error, setError: (v) => { error = v; }, drawAlert,
    nextGeneration: () => ++readGeneration, getGeneration: () => readGeneration,
    call, feedbackCall, ensureFeedbackUi, getFeedbackUi: () => feedbackUi,
    render, load, isCompare, isFeedback, notSaved: NOT_SAVED, listErrorPrefix: () => LIST_ERROR,
  });
  const send = (item, isRetry = false) => flow.send(item, { isRetry });`,
	],
	[
		'    readGeneration += 1;\n    selected = sessionId; view = null; feedbackView = null; record = null; loaded = ""; single = 0;\n    if (feedbackUi?.isFeedbackAlert(error) || error.startsWith(LIST_ERROR)) error = "";\n    confirming = null;',
		'    touchDraft();\n    roam.drafts.flush();\n    readGeneration += 1;\n    selected = sessionId; view = null; feedbackView = null; pending = readStoredPending(sessionId); busy = flow.isInFlight(selected); flow.onSelect(sessionId); setDrawnView(null, null); record = null; loaded = ""; single = 0;\n    confirming = null;',
	],
	[
		"    render();\n    void load();\n  }",
		"    render();\n    if (historyLoaded) {\n      if (!sessionId) { if (archiveView && !archivedLoaded) void load(); return; }\n      const known = [...sessions, ...archived].find((item) => item.ref === sessionId);\n      if (known) { void flow.openKnownRow(known); return; }\n    }\n    void load();\n  }",
	],
	[
		'      if (item.op === "delete" && item.sessionId === selected) select(null);',
		'      if (item.op === "delete" && item.sessionId === selected) { roam.place.markReplace(); select(null); }',
	],
	[
		'      const answer = await call("/history");\n      if (stale()) return;\n      sessions = answer.rows; // Keep the list even if the archive read fails.\n      readOnlyPage = answer.readOnly === true;\n      historyLoaded = true;\n      let stored = null;\n      if (archiveView || selected && !sessions.some((item) => item.ref === selected)) {\n        stored = (await call("/archive")).rows;\n        if (stale()) return;\n      }',
		"      const lists = await flow.loadLists(archiveView, selected, stale);\n      if (!lists) return;\n      sessions = lists.sessions; readOnlyPage = lists.readOnlyPage; historyLoaded = true;\n      const stored = lists.stored;",
	],
	[
		'      if (selected && !row) { error = "This session is not in the saved sessions."; selected = null; view = null; feedbackView = null; record = null; }',
		'      if (selected && !row) { error = "This session is not in the saved sessions."; roam.place.markReplace(); selected = null; view = null; feedbackView = null; record = null; pending = null; flow.onSelect(null); }',
	],
	[
		'      if (isCompare(row) && !busy && loaded !== `${row.sessionId}/${row.updatedAt}/${row.isNew}`) {\n        // A selection, mutation or newer read can invalidate this answer while it is in flight.\n        const wanted = row.sessionId;\n        const fresh = (await call(`/sessions/${wanted}`)).view;\n        if (stale() || wanted !== selected || fresh.sessionId !== wanted) return;\n        if (view?.sessionId === wanted && fresh.revision < view.revision) return;\n        view = fresh;\n        feedbackView = null;\n        loaded = `${row.sessionId}/${row.updatedAt}/${row.isNew}`;\n        if (view.isNew) call(`/sessions/${wanted}/seen`, { method: "POST", body: "{}" }).catch(() => {});',
		"      if (isCompare(row) && !busy && !flow.isTooLarge(row.sessionId) && loaded !== `${row.sessionId}/${row.updatedAt}/${row.isNew}`) {\n        const wanted = row.sessionId;\n        const fresh = (await call(`/sessions/${wanted}`)).view;\n        if (stale() || wanted !== selected || fresh.sessionId !== wanted) return;\n        if (view?.sessionId === wanted && fresh.revision < view.revision) return;\n        flow.applyCompare(wanted, fresh);",
	],
	[
		'      } else if (isFeedback(row) && !busy && (loaded !== `feedback:${row.sessionId}/${row.updatedAt}/${row.revision}/${row.isNew}` || ($("feedbackWork") && !feedbackUi))) {\n        const wanted = row.sessionId;\n        const fbKey = `feedback:${row.sessionId}/${row.updatedAt}/${row.revision}/${row.isNew}`;\n        const [fbReply] = await Promise.all([\n          loaded !== fbKey ? feedbackCall(`/sessions/${wanted}`) : Promise.resolve({ view: feedbackView }),\n          ensureFeedbackUi(),\n        ]);\n        const fresh = fbReply.view;\n        if (stale() || wanted !== selected || !fresh || fresh.sessionId !== wanted) return;\n        if (feedbackView?.sessionId === wanted && fresh.revision < feedbackView.revision) return;\n        feedbackView = fresh;\n        view = null;\n        loaded = fbKey;\n        if (feedbackView.isNew) feedbackCall(`/sessions/${wanted}/seen`, { method: "POST", body: "{}" }).catch(() => {});',
		'      } else if (isFeedback(row) && !busy && !flow.isTooLarge(row.sessionId) && (loaded !== `feedback:${row.sessionId}/${row.updatedAt}/${row.revision}/${row.isNew}` || ($("feedbackWork") && !feedbackUi))) {\n        const wanted = row.sessionId;\n        const fbKey = `feedback:${row.sessionId}/${row.updatedAt}/${row.revision}/${row.isNew}`;\n        const [fbReply] = await Promise.all([\n          loaded !== fbKey ? feedbackCall(`/sessions/${wanted}`) : Promise.resolve({ view: feedbackView }),\n          ensureFeedbackUi(),\n        ]);\n        const fresh = fbReply.view;\n        if (stale() || wanted !== selected || !fresh || fresh.sessionId !== wanted) return;\n        if (feedbackView?.sessionId === wanted && fresh.revision < feedbackView.revision) return;\n        flow.applyFeedback(wanted, fresh);',
	],
	[
		'    if (!decisionRefused && decision) decision.apply([{ version: A2UI_VERSION, updateDataModel: { surfaceId: DECISION, path: "/pick", value: draft.pick ? [draft.pick] : [] } }]);\n    render();\n  }',
		'    if (!decisionRefused && decision) decision.apply([{ version: A2UI_VERSION, updateDataModel: { surfaceId: DECISION, path: "/pick", value: draft.pick ? [draft.pick] : [] } }]);\n    render();\n    touchDraft();\n  }',
	],
	[
		"    draft.comments[id] = value;\n    syncDecisionFeedback(before);\n  }",
		"    draft.comments[id] = value;\n    syncDecisionFeedback(before);\n    touchDraft();\n  }",
	],
	[
		`  function frameUrlMatches(entry, fdoc = null) {\n    if (!entry?.frame) return true;\n    if (!entry.expectedUrl) return false;\n    let liveDoc, liveWin;\n    try {\n      liveDoc = entry.frame.contentDocument;\n      liveWin = entry.frame.contentWindow;\n    } catch {\n      return false;\n    }\n    if (!liveDoc || (fdoc && liveDoc !== fdoc)) return false;\n    let docUrl = "";\n    try { docUrl = dom.url(liveDoc); } catch { return false; }\n    if (normalizeDocUrl(docUrl) !== entry.expectedUrl) return false;\n    if (liveWin) {\n      let winUrl = "";\n      try { winUrl = liveWin.location?.href ?? ""; } catch { return false; }\n      if (winUrl && normalizeDocUrl(winUrl) !== entry.expectedUrl) return false;\n    }\n    return true;\n  }`,
		"  function frameUrlMatches(entry, fdoc = null) { return frameUrlMatchesSrcdoc(entry, fdoc, dom); }",
	],
	[
		"    if (idx >= 0) draft.pickr[idx] = updated;\n    else draft.pickr.push(updated);",
		"    if (idx >= 0) draft.pickr[idx] = updated;\n    else draft.pickr.push(updated);\n    touchDraft();",
	],
	[
		"    draft.pickr = next;\n    if (pickrPeek?.optionId === optionId && pickrPeek?.path === pathText) pickrPeek = null;",
		"    draft.pickr = next;\n    touchDraft();\n    if (pickrPeek?.optionId === optionId && pickrPeek?.path === pathText) pickrPeek = null;",
	],
	[
		'      optionId, round, label, frame, expectedUrl: frame ? normalizeDocUrl(frameUrl || frame.getAttribute?.("src") || "") : "",',
		'      optionId, round, label, frame, expectedUrl: frame ? (frameUrl || shownPageOf(frame) || "") : "",',
	],
	["      frame.src = frameUrl;", "      showPage(frame, frameUrl);"],
	[
		'    if (path === "/note") { draft.note = typeof value === "string" ? value : ""; return; }\n    if (path === "/next") {\n      const [round] = Array.isArray(value) ? value : [];\n      draft.next = view.nextRounds?.some((item) => item.roundId === round) ? round : FROM_FEEDBACK;\n      return;\n    }\n    if (path !== "/pick") return;\n    const [chosen] = Array.isArray(value) ? value : [];\n    draft.none = chosen === NO_FIT;\n    draft.pick = view.options.some((item) => item.optionId === chosen) ? chosen : null;\n    render();',
		'    if (path === "/note") { draft.note = typeof value === "string" ? value : ""; touchDraft(); return; }\n    if (path === "/next") {\n      const [round] = Array.isArray(value) ? value : [];\n      draft.next = view.nextRounds?.some((item) => item.roundId === round) ? round : FROM_FEEDBACK;\n      touchDraft();\n      return;\n    }\n    if (path !== "/pick") return;\n    const [chosen] = Array.isArray(value) ? value : [];\n    draft.none = chosen === NO_FIT;\n    draft.pick = view.options.some((item) => item.optionId === chosen) ? chosen : null;\n    render();\n    touchDraft();',
	],
	[
		"    } finally {\n      inRender = false;\n      emitChrome();\n    }",
		"    } finally {\n      inRender = false;\n      emitChrome();\n      roam.place.afterRender(archiveView, selected);\n    }",
	],
	[
		"  function renderBody() {\n    const isFb = Boolean(feedbackView);",
		"  function renderBody() {\n    setDrawnView(view, feedbackView);\n    const isFb = Boolean(feedbackView);",
	],
	[
		"    retryPending() { if (pending) void send(pending); },",
		"    retryPending() { if (pending) void send(pending, true); },",
	],
	[
		'    [win, "hashchange", () => { switchRenderer(forced() ?? (stored("renderer") === "a2ui" ? "a2ui" : "current")); select(hashId()); }],\n',
		"",
	],
	[
		"  return { ready, load, actions, close() {\n    closed = true; win.clearTimeout(timer);",
		'  return { ready, load, actions, touchDraft, applyPlace(place) { roam.place.runFromHost(() => { if (place.kind === "archive") { select(null); actions.setArchiveView(true); } else if (place.kind === "listed") { select(null); actions.setArchiveView(false); } else { select(place.id); } }); }, close() {\n    touchDraft(); roam.drafts.flush(); closed = true; setDrawnView(null, null); win.clearTimeout(timer);',
	],
];

const A2UI_JS_CHANGES = [
	[
		'export const A2UI_VERSION = "1.0";',
		'import { showPage } from "roam:show-page";\nexport const A2UI_VERSION = "1.0";',
	],
	["      frame.src = preview.frame;", "      showPage(frame, preview.frame);"],
	["        frame.src = c.frame;", "        showPage(frame, c.frame);"],
];

const FEEDBACK_JS_CHANGES = [
	[
		'import { PICKR_LIMITS, renderTextBlocks } from "./pickr.js";',
		'import { PICKR_LIMITS, renderTextBlocks } from "./pickr.js";\nimport { frameMatchesSrcdoc } from "roam:show-page";',
	],
	[
		'    const src = frame.getAttribute("src") || "";\n    if (!src) return null;\n    const loaded = new URL(doc.URL);\n    const expected = new URL(src, win.location.href);\n    if (loaded.origin !== expected.origin || loaded.pathname !== expected.pathname || loaded.search !== expected.search) return null;',
		"    if (!frameMatchesSrcdoc(frame, doc)) return null;",
	],
	[
		"  const storage = () => { try { return win.localStorage; } catch { return null; } };",
		"  const storage = () => actions.roam.store.local;",
	],
	[
		"  function saveDrafts() {\n    if (!currentSession) return true;",
		'  function saveDrafts(immediate = false) {\n    if (!currentSession) return true;\n    if (!immediate) { actions.roam.drafts.schedule("fb", writeDrafts); return true; }\n    actions.roam.drafts.cancelKey("fb");\n    return writeDrafts();\n  }\n  function writeDrafts() {\n    if (!currentSession) return true;',
	],
	[
		"  function clearSubmittedDrafts(nextView) {\n    let changed = false;\n    for (const item of nextView.items) {\n      const d = drafts[item.itemId];\n      if (!d) continue;\n      if (item.response || (d.round !== undefined && d.round !== itemRound(item))) {\n        delete drafts[item.itemId];\n        changed = true;\n      }\n    }\n    if (changed) saveDrafts();\n  }",
		'  function clearSubmittedDrafts(nextView) {\n    const res = actions.roam.drafts.clearSubmittedFeedback(drafts, batchNote, nextView, itemRound);\n    if (res.clearNote) { batchNote = ""; batchHost?.set({ note: "" }); }\n    const draftOk = !res.changed || saveDrafts(true);\n    const stripOk = !res.stripFailed || actions.roam.drafts.retryUnsent();\n    if (!draftOk || !stripOk) actions.draftStorage?.(false);\n    else if (res.stripFailed) actions.draftStorage?.(true);\n  }',
	],
	[
		`    noteDelivered(sessionId) {
      if (sessionId && sessionId !== currentSession) {
        try {
          const raw = storage()?.getItem(draftKey(sessionId));
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === "object" && parsed.note) {
              parsed.note = "";
              const hasAny = Object.values(parsed.items ?? {}).some((d) =>
                d?.pick || d?.includeBatch || (d?.comment ?? "").trim() || (Array.isArray(d?.pickr) && d.pickr.length > 0),
              );
              if (!hasAny) storage()?.removeItem(draftKey(sessionId));
              else storage()?.setItem(draftKey(sessionId), JSON.stringify(parsed));
            }
          }
        } catch {}
        return;
      }
      if (!batchNote) return;
      batchNote = "";
      saveDrafts();
      batchHost?.set({ note: "" });
    },`,
		`    noteOf(sessionId) { return sessionId === currentSession ? batchNote : null; },
    saveDraft(sessionId) {
      if (sessionId !== currentSession || !view) return false;
      actions.roam.drafts.cancelKey("fb");
      const stripOk = actions.roam.drafts.reconcileFeedbackDoc(drafts, batchNote, view);
      const draftOk = writeDrafts();
      if (!draftOk || (!stripOk && !actions.roam.drafts.retryUnsent())) actions.draftStorage?.(false);
      return true;
    },
    noteDelivered(sessionId, sentNote) {
      actions.roam.drafts.flushKey("fb");
      actions.roam.drafts.clearFeedbackNote(sessionId || currentSession, sentNote);
      if ((sessionId && sessionId !== currentSession) || !batchNote || !actions.roam.drafts.noteMatches(batchNote, sentNote)) return;
      batchNote = "";
      batchHost?.set({ note: "" });
    },`,
	],
	[
		"  try { saved = JSON.parse(win.sessionStorage.getItem(storageKey)); } catch {}",
		"  try { saved = JSON.parse(bridge.roam.store.session.getItem(storageKey)); } catch {}",
	],
	[
		"  function save() {\n    try {\n      win.sessionStorage.setItem(storageKey, JSON.stringify({ selected, pin, other, drafts: [...drafts] }));\n      storageError = false;\n    } catch { storageError = true; }\n  }",
		'  function writeSplice() {\n    const prev = storageError;\n    try {\n      bridge.roam.store.session.setItem(storageKey, JSON.stringify({ selected, pin, other, drafts: [...drafts] }));\n      storageError = false;\n    } catch { storageError = true; }\n    if (storageError !== prev) draw();\n  }\n  function save(immediate = false) {\n    if (!immediate) { bridge.roam.drafts.schedule("splice", writeSplice); return; }\n    bridge.roam.drafts.cancelKey("splice");\n    writeSplice();\n  }',
	],
	[
		"      const confirmed = new Set([...view.relay.requests, ...view.responseActions].map((row) => row.actionId));\n      for (const [id, d] of drafts) {\n        if (d.sent && confirmed.has(d.sent)) { drafts.delete(id); save(); }\n      }",
		"      const confirmed = new Set([...view.relay.requests, ...view.responseActions].map((row) => row.actionId));\n      const res = bridge.roam.drafts.reconcileSpliceMap(drafts, view, confirmed, find, itemRound);\n      if (res.changed) save(true);\n      if (res.stripFailed) { const ok = bridge.roam.drafts.retryUnsent(); if (!ok) storageError = true; bridge.reportStorage(ok); }",
	],
	[
		'    draftStorage(ok) {\n      const cur = bridge.getError();\n      if (!ok) {\n        if (!cur || cur.startsWith("At most ")) bridge.setError(DRAFT_STORAGE_ERROR);\n      } else if (cur === DRAFT_STORAGE_ERROR) {\n        bridge.setError("");\n      }\n    },',
		"    draftStorage(ok) { bridge.reportStorage(ok); },",
	],
	[
		"    pickrRefresh: bridge.pickrRefresh,\n  });",
		"    pickrRefresh: bridge.pickrRefresh,\n    roam: bridge.roam,\n  });",
	],
];

const THEME_JS_CHANGES = [
	['if (typeof window !== "undefined") initTheme(window);', "/* initialized by walkr-ui/src/boot.ts */"],
];

const PATCHES = new Map([
	["compare.js", COMPARE_JS_CHANGES],
	["a2ui.js", A2UI_JS_CHANGES],
	["feedback.js", FEEDBACK_JS_CHANGES],
	["theme.js", THEME_JS_CHANGES],
]);

const patchedHtml = changed("compare.html", readWalkr("compare.html"), [
	[
		'  <link rel="stylesheet" href="/theme.css">\n  <link rel="stylesheet" href="/_walkr/compare/a2ui.css">\n  <link rel="stylesheet" href="/_walkr/compare/compare.css">\n  <script type="module" src="/theme.js"></script>',
		'  <link rel="stylesheet" href="app.css">',
	],
	[
		'<body data-compare data-token="__TOKEN__" data-frames="__FRAMES__" data-feedback-frames="__FEEDBACK_FRAMES__">',
		`<body data-token="pi-roam" data-frames="/_walkr/compare/o/${FRAME_CAP}" data-feedback-frames="/_walkr/feedback/o/${FRAME_CAP}">`,
	],
	['      <span class="cmp-mark"><!--walkr-foot-->walk<span class="cmp-mark-r">r</span></span>\n', ""],
	["<!--walkr-sections-->", ""],
	["<!--walkr-guides-->", GUIDE_TEMPLATE],
	['<script type="module" src="/_walkr/compare/app.js"></script>', '<script type="module" src="app.js"></script>'],
]);
// Check leftover `<!--walkr-...-->` markers and URLs before stripping ordinary HTML comments.
checkPatched("compare.html", patchedHtml);
const html = stripComments("compare.html", patchedHtml);
if (/(?:href|src)="\//.test(html)) throw new Error("compare.html: unpatched root-relative asset link remains");

const readCheckedCss = (name) => {
	const css = readWalkr(name);
	checkPatched(name, css);
	return css;
};
const appCss = transformSync(
	`${["theme.css", "a2ui.css", "compare.css"].map(readCheckedCss).join("\n")}\n#alertText{white-space:pre-line}`,
	{ loader: "css", minify: true },
).code;
const feedbackCss = transformSync(readCheckedCss("feedback.css"), { loader: "css", minify: true }).code;

const bundled = await build({
	absWorkingDir: here,
	entryPoints: {
		app: "src/boot.ts",
		feedback: "walkr:feedback.js",
		"compare-a2ui": "walkr:compare-a2ui.js",
	},
	outdir: ".",
	chunkNames: "shared-[hash]",
	splitting: true,
	bundle: true,
	write: false,
	format: "esm",
	target: "es2023",
	minify: true,
	legalComments: "none",
	plugins: [
		{
			name: "walkr",
			setup: ({ onResolve, onLoad }) => {
				onResolve({ filter: /^roam:show-page$/ }, () => ({ path: join(here, "src/show-page.ts") }));
				onResolve({ filter: /^walkr:/ }, ({ path }) => ({
					path: path.slice("walkr:".length),
					namespace: "walkr",
				}));
				onResolve({ filter: /^\.\//, namespace: "walkr" }, ({ path, importer }) => ({
					path: relative("/", resolve("/", dirname(importer), path)),
					namespace: "walkr",
				}));
				onLoad({ filter: /.*/, namespace: "walkr" }, ({ path }) => {
					const raw = readWalkr(path);
					const changes = PATCHES.get(path);
					const contents = changes === undefined ? raw : changed(path, raw, changes);
					checkPatched(path, contents);
					return { contents, loader: "js" };
				});
			},
		},
	],
});

const files = {
	"app.css": { type: "text/css; charset=utf-8", body: appCss },
	"feedback.css": { type: "text/css; charset=utf-8", body: feedbackCss },
};
for (const out of [...bundled.outputFiles].sort((a, b) => (a.path < b.path ? -1 : 1))) {
	files[basename(out.path)] = { type: "text/javascript; charset=utf-8", body: out.text };
}

const sourceDigest = createHash("sha256");
for (const [name, text] of [...used].sort(([a], [b]) => (a < b ? -1 : 1))) sourceDigest.update(`${name}\0${text}\0`);

const buildHash = createHash("sha256").update(html).update("\0");
for (const [name, entry] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) {
	buildHash.update(name).update("\0").update(entry.body).update("\0");
}
const buildDigest = buildHash.digest("hex").slice(0, 16);

const text = `// Generated by walkr-ui/build.mjs. Do not edit.
// From Walkr (packages/walkr), sources sha256 ${sourceDigest.digest("hex").slice(0, 16)}, protocol ${protocol}.
// biome-ignore-all lint: generated
// biome-ignore-all assist: generated
// biome-ignore format: generated
export const { WALKR_PROTOCOL, WALKR_DIGEST, WALKR_HTML, WALKR_FILES } = {
	WALKR_PROTOCOL: ${protocol},
	WALKR_DIGEST: ${JSON.stringify(buildDigest)},
	WALKR_HTML: ${JSON.stringify(html)},
	WALKR_FILES: ${JSON.stringify(files)},
};
`;

const target = join(here, "walkr-ui.mjs");
if (mode === "--check") {
	if (readFileSync(target, "utf8") !== text) {
		console.error(
			"walkr-ui.mjs is not what this Walkr gives: run plugins-local/servr/walkr-ui/build.mjs without --check",
		);
		process.exit(1);
	}
} else {
	writeFileSync(target, text);
}
console.log(
	`walkr-ui.mjs: ${text.length} bytes (${buildDigest}, protocol ${protocol}) from ${used.size} files of Walkr`,
);
