import type { MarkdownTransformContext, MarkdownTransformer } from "../../../core/extensions/types.ts";
import { cleanDisplayText } from "../../../utils/shell.ts";

/**
 * Cleans the text and applies extension Markdown transformers, whose styling stays. `isStreaming` is read per
 * transform, so a reused component sees a stream end.
 */
export function createMarkdownTransform(
	messageType: MarkdownTransformContext["messageType"],
	isStreaming: () => boolean,
	transformers: readonly MarkdownTransformer[],
	messageId?: string,
	timestamp?: string,
): (markdown: string, availableWidth: number) => string {
	return (markdown, availableWidth) =>
		applyMarkdownTransformers(
			cleanDisplayText(markdown),
			{ messageType, isStreaming: isStreaming(), availableWidth, messageId, timestamp },
			transformers,
		);
}

function applyMarkdownTransformers(
	markdown: string,
	context: MarkdownTransformContext,
	transformers: readonly MarkdownTransformer[],
): string {
	let transformedMarkdown = markdown;
	for (const transformer of transformers) {
		try {
			const transformed = transformer(transformedMarkdown, context);
			if (typeof transformed === "string") {
				transformedMarkdown = transformed;
			}
		} catch {
			// Keep the current Markdown and continue with the next transformer.
		}
	}
	return transformedMarkdown;
}
