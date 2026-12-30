// Pictures for the tests: made in the page, and read back by their pixels.

/** A picture of `w` times `h` pixels in a file, as a paste gives it. */
export async function pictureOf(w: number, h: number, paint: (pen: CanvasRenderingContext2D) => void): Promise<File> {
	const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
	paint(canvas.getContext("2d")!);
	const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
	return new File([blob!], "pasted.png", { type: "image/png" });
}

/** The size of the picture in `file`, and the colour of each of its points. */
export async function read(file: File) {
	const bitmap = await createImageBitmap(file);
	const { width: w, height: h } = bitmap;
	const pen = new OffscreenCanvas(w, h).getContext("2d")!;
	pen.drawImage(bitmap, 0, 0);
	return { w, h, at: (x: number, y: number) => [...pen.getImageData(x, y, 1, 1).data.slice(0, 3)].join() };
}
