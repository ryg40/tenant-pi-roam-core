<script lang="ts">
// biome-ignore-all lint: Biome 2.3.5 checks only the script tag and flags template bindings in Svelte 5 files.

import { anyListVisible, RESULT_CONTEXT, type ResultContext } from "roam:page";
import * as results from "roam:result-state";
import { getContext } from "svelte";
import type { ChangeAction, StoredPage } from "./types.ts";

let {
	locked,
	guarded,
	dockOffset,
	start,
	reload,
}: {
	locked: boolean;
	guarded: boolean;
	dockOffset: number;
	start: (action: ChangeAction, items?: readonly StoredPage[], event?: MouseEvent) => void;
	reload: () => void;
} = $props();

const ctx = getContext<ResultContext>(RESULT_CONTEXT);
const state = $derived(ctx.current);
const outcomes = $derived(state.outcomes);
const working = $derived(state.running !== null);
const failed = $derived(outcomes.some(results.hasFailure));
const kind = $derived(failed ? "failed" : outcomes.length > 0 ? "done" : "working");
const closeAll = () => ctx.source.result.set((before) => results.dismissOutcome(before));
const closeOne = (id: number) => ctx.source.result.set((before) => results.dismissOutcome(before, id));

function leave(node: HTMLElement) {
	if (typeof node.animate !== "function") return { duration: 0 };
	const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
	return {
		duration: reduced ? 200 : 400,
		easing: (t: number) => 1 - (1 - t) ** 3,
		css: (t: number, u: number) =>
			reduced ? `opacity:${t}` : `opacity:${t};transform:translate3d(0,${(14 * u).toFixed(2)}px,0)`,
	};
}

function undo(cur: results.ResultOutcome) {
	if (locked || guarded) return;
	if (!ctx.source.result.read().outcomes.some((o) => o.id === cur.id)) return;
	const reverse = results.undoActionOf(cur.action);
	const items = results.undoableItems(cur);
	if (reverse && items.length > 0) start(reverse, items);
}

async function retry(cur: results.ResultOutcome, event: MouseEvent) {
	if (locked || guarded) return;
	let runId = 0;
	ctx.source.result.set((before) => {
		const started = results.beginRetryCheck(before, cur.id);
		if (started === null) return before;
		runId = started.runId;
		return started.state;
	});
	if (runId === 0) return;
	const refreshed = await ctx.source.refresh();
	let resend: ReturnType<typeof results.finishRetryCheck>["resend"];
	ctx.source.result.set((before) => {
		const fresh = refreshed
			? { page: (slug: string) => ctx.source.page(slug), unopened: ctx.source.unopened() }
			: null;
		const done = results.finishRetryCheck(before, runId, fresh, anyListVisible());
		resend = done.resend;
		return done.state;
	});
	if (resend) start(resend.action, resend.rows, event);
	else if (refreshed) reload();
}
</script>

{#if outcomes.length > 0 || working}
	<div class="cfm-toast" class:cfm-ok={kind === "done"} class:cfm-error={kind === "failed"} data-artifacts-result={kind} role={failed ? "alert" : "status"} style:--toast-bottom={dockOffset ? `${dockOffset + 16}px` : undefined} out:leave onkeydown={(event) => { if (outcomes.length > 0 && event.key === "Escape" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); event.stopPropagation(); if (!event.repeat) closeAll(); } }}>
		{#if outcomes.length > 0}
			{#each outcomes as outcome (outcome.action)}
				{@const rowFailed = results.hasFailure(outcome)}
				{@const duration = results.resultDurationMs(outcome)}
				<div class="cfm-toast-entry" data-artifacts-outcome={outcome.action}>
					<div class="cfm-toast-row">
						<span class:fail={rowFailed}>{rowFailed ? "" : "✓ "}{results.resultText(outcome)}</span>
						<div class="cfm-toast-actions">
							{#if results.retryableItems(outcome).length}<button type="button" data-artifacts-result-retry="" disabled={locked || guarded} onclick={(event) => retry(outcome, event)}>Retry</button>{/if}
							{#if results.canUndo(outcome)}<button type="button" data-artifacts-result-undo="" disabled={locked || guarded} onclick={() => undo(outcome)}>Undo</button>{/if}
							{#if outcomes.length === 1}<button type="button" data-artifacts-result-close="" onclick={closeAll}>Close</button>{/if}
						</div>
					</div>
					{#if outcome.retryNote && !working}
						<p class="result-note">{outcome.retryNote}</p>
					{/if}
					{#if rowFailed}
						<ul class="failures">
							{#each outcome.unconfirmed as item (item.slug)}
								<li>{item.title} ({item.repo || "No repo"}) · <code>{item.slug}</code> · <strong class="fail">Not confirmed</strong> · The reply was lost. Check the list before retrying.</li>
							{/each}
							{#each outcome.refused as { item, code } (item.slug)}
								<li>{item.title} ({item.repo || "No repo"}) · <code>{item.slug}</code> · <strong class="fail">{code}</strong>{#if code === results.REPAIR_CODE} · An earlier replacement did not end. Repair it in a shell: <code>artifactr upload FILE --replace {item.slug}</code>{/if}</li>
							{/each}
						</ul>
					{/if}
					{#if duration !== null}
						{#key outcome.id}<span class="cfm-toast-ttl" aria-hidden="true" style:animation-duration={`${duration}ms`} onanimationend={() => closeOne(outcome.id)}></span>{/key}
					{/if}
				</div>
			{/each}
			{#if outcomes.length > 1 || working}
				<div class="cfm-toast-foot">
					{#if working}<p class="result-note" role="status">Working…</p>{/if}
					{#if outcomes.length > 1}<button type="button" data-artifacts-result-close="" onclick={closeAll}>Close</button>{/if}
				</div>
			{/if}
		{:else}
			<div class="cfm-toast-row"><span>Working…</span></div>
		{/if}
	</div>
{/if}
