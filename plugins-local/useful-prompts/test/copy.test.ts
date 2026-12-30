// What the page copies is the text of upstream: `prompts.json` gives each text byte for byte, and what it adds for the
// files changes none of them.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { type Library, withFiles } from "../library.ts";

const scratch = mkdtempSync(join(tmpdir(), "useful-prompts-"));
after(() => rmSync(scratch, { recursive: true }));

it("copies the bytes after the front matter, and of each file, whatever is in them", () => {
	const odd =
		'\n# Odd  \n\n---\nname: no front matter\n---\n\ttab, "quotes", `code`, é, 漢字, \u2028, \ufeff and a last line without an end';
	const file = "a\n\n\n===== b =====\n";
	const checkout = join(scratch, "checkout");
	const skill = join(checkout, "pstack/skills/odd");
	mkdirSync(join(skill, "references"), { recursive: true });
	writeFileSync(join(checkout, "pstack/LICENSE"), "MIT License\n");
	writeFileSync(join(skill, "SKILL.md"), `---\nname: odd\ndescription: "An \\"odd\\" one."\n---\n${odd}`);
	writeFileSync(join(skill, "references/a.md"), file);
	const git = (...args: readonly string[]) =>
		execFileSync("git", ["-C", checkout, "-c", "user.name=t", "-c", "user.email=t@example.com", ...args]);
	git("init", "--quiet");
	git("add", ".");
	git("commit", "--quiet", "--no-gpg-sign", "-m", "one");
	// The import writes beside itself.
	const plugin = join(scratch, "plugin");
	mkdirSync(plugin);
	for (const name of ["import.mjs", "groups.ts", "needs.mjs", "words.mjs"])
		cpSync(fileURLToPath(new URL(`../${name}`, import.meta.url)), join(plugin, name));
	writeFileSync(join(plugin, "search-words.txt"), "odd: strange\n");
	writeFileSync(join(plugin, "descriptions.txt"), "# none\n");
	writeFileSync(join(plugin, "groups.txt"), "odd: write light\n");
	writeFileSync(join(plugin, "sets.txt"), "# none\n");
	const imported = () => {
		execFileSync(process.execPath, [join(plugin, "import.mjs"), checkout, "HEAD"]);
		const { entries } = JSON.parse(readFileSync(join(plugin, "prompts.json"), "utf8")) as Library;
		return entries;
	};
	const entries = imported();
	const [entry] = entries;
	assert.equal(entries.length, 1);
	assert.equal(entry?.description, 'An "odd" one.');
	assert.equal(entry?.text, odd);
	const withItsFile = `${odd}\n===== references/a.md =====\n\n${file}`;
	assert.equal(withFiles(entry), withItsFile);
	// With an adapted text the original stays as it is.
	mkdirSync(join(plugin, "adapted"));
	const commit = git("rev-parse", "HEAD").toString().trim();
	const head = `---\ndescription: Odd.\nsource: skills/odd/SKILL.md\ncommit: ${commit}\n---\n`;
	writeFileSync(join(plugin, "adapted/odd.md"), `${head}\nEven.\n`);
	const [adapted] = imported();
	assert.equal(adapted?.text, "\nEven.\n");
	assert.ok(adapted.kind === "prompt" && adapted.original !== null);
	assert.equal(withFiles(adapted.original), withItsFile);
});
