// The Markdown of an agent. Its text is untrusted: only the HTML that GitHub allows is drawn, a link goes only to a web or
// mail address, and a picture is a link to it, so nothing of another site loads by itself. A whole page of HTML shows in a
// frame of its own (`html-page.tsx`).

import { githubTags } from "@earendil-works/elanor-markdown/core";
import { CodeBlock, imageLinks, Markdown, type MarkdownCodeBlockProps } from "@earendil-works/elanor-markdown/react";
import styles from "./answer.module.css";
import { HtmlPage, htmlAnswer, isHtmlPage } from "./html-page.tsx";

/** An agent's Markdown. */
export function Answer({ text }: { readonly text: string }) {
	const page = htmlAnswer(text);
	return (
		<div className={styles.answer}>
			{page === undefined ? (
				<Markdown allowedTags={githubTags} breaks components={COMPONENTS} text={text} />
			) : (
				<Code {...page} />
			)}
		</div>
	);
}

/** A block of code, or the page that it draws. The language of code stands in a head, with the copy button beside it. */
function Code(props: MarkdownCodeBlockProps) {
	const code = <CodeBlock {...props} languageName={props.language ?? undefined} />;
	return isHtmlPage(props) ? <HtmlPage html={props.code}>{code}</HtmlPage> : code;
}

const COMPONENTS = { ...imageLinks, codeBlock: Code };
