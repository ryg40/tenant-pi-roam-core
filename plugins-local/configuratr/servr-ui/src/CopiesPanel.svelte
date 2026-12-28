<script lang="ts">
// biome-ignore-all lint: Svelte 5 runes trigger a Biome 2.3.5 Svelte parser crash.
// biome-ignore-all assist: Svelte file
// biome-ignore-all format: Svelte file
// The "Last saves" panel inside servr's detail sheet: lists backup copies of one writable file, previews restoring a
// chosen copy with the server's diff and secret checks, and applies the restore once using the server review ticket.
import { getContext, onDestroy, onMount, tick, untrack } from "svelte";
import type { Copy, SavedFile } from "../../own.ts";
import { focusTarget, isFocusedInOrBody, isFocusedOutside, MOUNT, type MountState } from "./page.ts";
import type { BackReview, BackSaveResult } from "./types.ts";

let {
	file,
	label,
	path,
	copiesGen = 0,
	onBack,
	onRestore,
	onReload,
}: {
	file: SavedFile;
	label: string;
	path: string;
	copiesGen?: number;
	onBack?: () => void;
	onRestore: (fileLabel: string, id: string) => Promise<BackSaveResult>;
	onReload: () => void;
} = $props();

const { source } = getContext<MountState>(MOUNT);

type Phase =
	| { kind: "loading" }
	| { kind: "load-error"; message: string }
	| { kind: "list"; copies: readonly Copy[] }
	| { kind: "reviewing"; copy: string }
	| { kind: "review"; copy: string; review: BackReview }
	| { kind: "saving"; copy: string; review: BackReview }
	| { kind: "refused"; message: string; copy: string }
	| { kind: "unknown"; message: string }
	| { kind: "partial"; message: string; backup: string | null }
	| { kind: "saved"; backup: string | null };

let phase = $state<Phase>({ kind: "loading" });
let lastCopies: readonly Copy[] | null = null;
let lastPicked: string | null = null;
let disposed = false;
let section: HTMLElement | undefined = $state();
let backButton: HTMLButtonElement | undefined = $state();

const formatAt = (ms: number) =>
	new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(ms));

const changedText = (changed: readonly string[] | null) =>
	changed === null
		? "What changed after it is not known"
		: changed.length === 0
			? "Nothing that shows here changed after it"
			: `Changed after it: ${changed.join(", ")}`;

function hasFocus(): boolean {
	if (!section) return false;
	const root = section.getRootNode();
	const active = root instanceof ShadowRoot ? root.activeElement : document.activeElement;
	return active !== null && section.contains(active);
}

function focusElement(target: HTMLElement | null) {
	focusTarget(target ?? backButton ?? section ?? null);
}

function focusStep(allow = Boolean(section && isFocusedInOrBody(section))) {
	if (!allow) return;
	void tick().then(() => {
		if (disposed || !section || !isFocusedInOrBody(section)) return;
		const target =
			section.querySelector<HTMLElement>("[data-copy-focus]") ??
			section.querySelector<HTMLElement>("button:not(:disabled)");
		focusElement(target);
	});
}

function focusList(force: boolean, hadFocus: boolean) {
	if (!force && !hadFocus) return;
	void tick().then(() => {
		if (disposed || !section || isFocusedOutside(section)) return;
		// On a quiet reload, keep focus on the element that already holds it inside the list.
		if (!force && (hasFocus() || !isFocusedInOrBody(section))) return;
		const buttons = [...section.querySelectorAll<HTMLButtonElement>("button.cfm-copy-item:not(:disabled)")];
		const picked = lastPicked === null ? undefined : buttons.find((item) => item.dataset.copy === lastPicked);
		focusElement(picked ?? buttons[0] ?? section.querySelector<HTMLElement>("[data-copy-focus]"));
	});
}

let loadGen = 0;
async function loadCopies(target: SavedFile = file, moveFocus = false, quiet = false) {
	const mine = ++loadGen;
	if (!quiet) {
		phase = { kind: "loading" };
		if (moveFocus) focusStep(true);
	}
	const answer = await source.copies(target);
	if (disposed || mine !== loadGen) return;
	if (!answer.ok) {
		if (!quiet) {
			const keep = moveFocus ? Boolean(section && isFocusedInOrBody(section)) : hasFocus();
			phase = { kind: "load-error", message: answer.error.message };
			focusStep(keep);
		}
		return;
	}
	lastCopies = answer.value;
	if (!quiet || phase.kind === "list") {
		const hadFocus = hasFocus();
		phase = { kind: "list", copies: answer.value };
		focusList(moveFocus && Boolean(section && isFocusedInOrBody(section)), hadFocus);
	}
}

function backToList() {
	if (lastCopies !== null) {
		loadGen += 1;
		phase = { kind: "list", copies: lastCopies };
		focusList(true, true);
	} else {
		void loadCopies(file, true, false);
	}
}

async function pickCopy(copy: string) {
	lastPicked = copy;
	const mine = ++loadGen;
	phase = { kind: "reviewing", copy };
	focusStep(true);
	const answer = await source.reviewBack(file, copy);
	if (disposed || mine !== loadGen) return;
	const keep = Boolean(section && isFocusedInOrBody(section));
	if (!answer.ok) phase = { kind: "refused", copy, message: answer.error.message };
	else phase = { kind: "review", copy, review: answer.value };
	focusStep(keep);
}

async function confirm(copy: string, review: BackReview) {
	if (!review.changed) return;
	const mine = ++loadGen;
	phase = { kind: "saving", copy, review };
	const answer = await onRestore(label, review.id);
	if (disposed || mine !== loadGen) return;
	const keep = Boolean(section && isFocusedInOrBody(section));
	if (!answer.ok) {
		phase = answer.unknown
			? { kind: "unknown", message: answer.message }
			: { kind: "refused", copy, message: answer.message };
	} else if (answer.problem !== null) {
		phase = { kind: "partial", message: answer.problem, backup: answer.backup };
	} else {
		lastCopies = null;
		phase = { kind: "saved", backup: answer.backup };
	}
	focusStep(keep);
}

onMount(() => {
	// Move focus into the panel when opened in place of the row tabs so focus does not fall to body.
	if (onBack) backButton?.focus({ preventScroll: true });
});

onDestroy(() => {
	disposed = true;
	loadGen += 1;
});

let loadedFile: SavedFile | null = null;
let seenGen = untrack(() => copiesGen);
$effect(() => {
	const current = file;
	const gen = copiesGen;
	if (current !== loadedFile) {
		loadedFile = current;
		seenGen = gen;
		lastCopies = null;
		lastPicked = null;
		void untrack(() => loadCopies(current, false, false));
		return;
	}
	if (gen !== seenGen) {
		seenGen = gen;
		lastCopies = null;
		// Restart an open or loading list on new server state without replacing an open review.
		const currentPhase = untrack(() => phase.kind);
		if (currentPhase === "list" || currentPhase === "loading") {
			void untrack(() => loadCopies(current, false, currentPhase === "list"));
		}
	}
});
</script>

<section class="cfm-copies" aria-label="Last saves of {label}" bind:this={section}>
	{#if onBack}
		<div class="cfm-copies-head">
			<div>
				<h3>Last saves of {label}</h3>
				<p class="cfm-small">{path}</p>
			</div>
			<button type="button" class="cfm-btn" bind:this={backButton} onclick={onBack}>Back</button>
		</div>
	{/if}
	<p class="cfm-small">servr copies the file before each save. Choose a copy to see what taking it back would change.</p>

	{#if phase.kind === "loading"}
		<p class="cfm-small" role="status" data-copy-focus="">Reading the copies...</p>
	{:else if phase.kind === "load-error"}
		<p class="cfm-alert" role="alert" data-copy-focus="">{phase.message}</p>
		<div class="cfm-actions">
			<button type="button" class="cfm-btn" onclick={() => void loadCopies(file, true, false)}>Retry</button>
		</div>
	{:else if phase.kind === "list"}
		{#if phase.copies.length === 0}
			<p class="cfm-small" data-copy-focus="">No copy yet. The first save makes one.</p>
		{:else}
			<ul class="cfm-copy-list">
				{#each phase.copies as item (item.copy)}
					<li>
						<button
							type="button"
							class="cfm-copy-item"
							data-copy={item.copy}
							disabled={!item.readable}
							onclick={() => void pickCopy(item.copy)}
						>
							<strong>{formatAt(item.at)}</strong>
							<span class="cfm-small">{item.readable ? changedText(item.changed) : "This copy cannot be read."}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else if phase.kind === "reviewing"}
		<p class="cfm-small" role="status" data-copy-focus="">Asking servr what would change...</p>
	{:else if phase.kind === "review" || phase.kind === "saving"}
		{@const busy = phase.kind === "saving"}
		{@const review = phase.review}
		<p class="cfm-small"><code>{review.path}</code></p>
		{#if !review.changed}
			<p class="cfm-small" role="status" data-copy-focus="">The file already has the values of this copy.</p>
		{:else}
			<pre class="cfm-diff">{#each review.lines as line, index (index)}<span class={line.sign === "+" ? "cfm-plus" : "cfm-minus"}>{`${line.sign} ${line.text}\n`}</span>{/each}</pre>
			{#if review.rest}
				<p class="cfm-alert" role="status">This copy also differs in keys that a save here does not change. They stay as they are now.</p>
			{/if}
			<p class="cfm-small">Save writes a backup copy beside the file, then the new file.</p>
		{/if}
		{#if busy}<p class="cfm-small" role="status">Saving...</p>{/if}
		<div class="cfm-actions">
			<button type="button" class="cfm-btn" data-copy-focus={review.changed ? "" : undefined} disabled={busy} onclick={backToList}>Back</button>
			{#if review.changed}
				<button
					type="button"
					class="cfm-btn cfm-main"
					aria-disabled={busy}
					onclick={() => {
						if (!busy) void confirm(phase.copy, review);
					}}
				>Save now</button>
			{/if}
		</div>
	{:else if phase.kind === "refused"}
		<div class="cfm-save cfm-refused">
			<p class="cfm-small" role="alert" data-copy-focus=""><strong class="cfm-error">Refused: {phase.message}</strong></p>
			<div class="cfm-actions">
				<button type="button" class="cfm-btn" onclick={backToList}>Back</button>
				<button type="button" class="cfm-btn cfm-main" onclick={() => { lastCopies = null; onReload(); void loadCopies(file, true, false); }}>Reload</button>
			</div>
		</div>
	{:else if phase.kind === "unknown"}
		<div class="cfm-save cfm-refused">
			<p class="cfm-small" role="alert" data-copy-focus=""><strong class="cfm-error">{phase.message}</strong></p>
			<div class="cfm-actions">
				<button type="button" class="cfm-btn cfm-main" onclick={() => { lastCopies = null; onReload(); void loadCopies(file, true, false); }}>Reload</button>
			</div>
		</div>
	{:else if phase.kind === "partial"}
		<div class="cfm-save cfm-refused">
			<p class="cfm-small" role="alert" data-copy-focus=""><strong class="cfm-error">Not all of it was saved: {phase.message}</strong></p>
			{#if phase.backup}<p class="cfm-small">Backup copy: <code>{phase.backup}</code></p>{/if}
			<div class="cfm-actions">
				<button type="button" class="cfm-btn" onclick={() => { lastCopies = null; onReload(); void loadCopies(file, true, false); }}>Reload</button>
			</div>
		</div>
	{:else if phase.kind === "saved"}
		<p class="cfm-saved" role="status" data-copy-focus="">Saved. A new session of the harness gets the change.</p>
		{#if phase.backup}<p class="cfm-small">Backup copy: <code>{phase.backup}</code></p>{/if}
		<div class="cfm-actions">
			<button type="button" class="cfm-btn" onclick={() => void loadCopies(file, true, false)}>Back to copies</button>
		</div>
	{/if}
</section>
