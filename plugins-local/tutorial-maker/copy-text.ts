// A text into the clipboard, also where the browser gives a page no clipboard (http on another computer).

/** Copies `text`; whether it worked. */
export async function copyText(text: string): Promise<boolean> {
	const { clipboard } = navigator as Partial<Navigator>;
	const copied = await clipboard?.writeText(text).then(
		() => true,
		() => false,
	);
	if (copied === true) return true;
	const area = document.createElement("textarea");
	area.value = text;
	area.style.cssText = "position:fixed;inset:0 auto auto 0;opacity:0";
	document.body.append(area);
	area.select();
	try {
		return document.execCommand("copy");
	} finally {
		area.remove();
	}
}
