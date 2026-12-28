// Per-person browser storage wrapper for Walkr's iframe (`localStorage` and `sessionStorage`), plus Pi Roam's
// light/dark theme fallback (`torch-light` / `torch-dark`) and theme picker wiring. Every key includes the encoded
// person ID so another person signing in on the same browser sees nothing of the first person's state.

export type StorageLike = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
	removeItem(key: string): void;
};

export type PersonStore = {
	readonly prefix: string;
	readonly themeKey: string;
	readonly local: StorageLike;
	readonly session: StorageLike;
	/** Unprefixed keys under `subPrefix` in `localStorage`. */
	readonly listLocalKeys: (subPrefix: string) => string[];
	/** True when any unpersisted write under `subPrefix` is still held only in memory. */
	readonly hasLocalFallback: (subPrefix: string) => boolean;
};

const STORE_NAMESPACE = "roam:walkr";
const THEME_KEY = "human-review:theme";

/**
 * Wraps one browser storage area behind `prefix`. When browser storage is full or blocked, failed `setItem` calls
 * still keep the latest value in `fallback` (in memory for this tab) and rethrow so the caller warns the user.
 */
function scopedStorage(
	win: Window,
	pick: "localStorage" | "sessionStorage",
	prefix: string,
	fallback: Map<string, string>,
): StorageLike {
	const raw = (): Storage | null => {
		try {
			return win[pick];
		} catch {
			return null;
		}
	};
	return {
		getItem(key: string) {
			if (fallback.has(key)) return fallback.get(key)!;
			const s = raw();
			if (s === null) return null;
			try {
				return s.getItem(prefix + key);
			} catch {
				return null;
			}
		},
		setItem(key: string, value: string) {
			const s = raw();
			if (s === null) {
				fallback.set(key, value);
				throw new Error("Storage is unavailable.");
			}
			try {
				s.setItem(prefix + key, value);
				fallback.delete(key);
			} catch (error) {
				fallback.set(key, value);
				throw error;
			}
		},
		removeItem(key: string) {
			fallback.delete(key);
			const s = raw();
			if (s !== null) {
				try {
					s.removeItem(prefix + key);
				} catch {}
			}
		},
	};
}

/** Creates the person-scoped store for Walkr's iframe. */
export function createPersonStore(win: Window, personId: string): PersonStore {
	const prefix = `${STORE_NAMESPACE}:${encodeURIComponent(personId)}:`;
	const localFallback = new Map<string, string>();
	const sessionFallback = new Map<string, string>();
	const local = scopedStorage(win, "localStorage", prefix, localFallback);
	const session = scopedStorage(win, "sessionStorage", prefix, sessionFallback);
	const listLocalKeys = (subPrefix: string): string[] => {
		const fullPrefix = prefix + subPrefix;
		const found = new Set<string>();
		for (const key of localFallback.keys()) {
			if (key.startsWith(subPrefix)) found.add(key);
		}
		try {
			const raw = win.localStorage;
			for (let i = 0; i < raw.length; i++) {
				const k = raw.key(i);
				if (k?.startsWith(fullPrefix)) found.add(k.slice(prefix.length));
			}
		} catch {}
		return [...found];
	};
	const hasLocalFallback = (subPrefix: string): boolean => {
		for (const key of localFallback.keys()) if (key.startsWith(subPrefix)) return true;
		return false;
	};
	return { prefix, themeKey: prefix + THEME_KEY, local, session, listLocalKeys, hasLocalFallback };
}

/** Torch Light, whatever the device asks for; Torch Dark only while Pi Roam's Theme is "Dark". */
export function hostThemeOf(win: Window): "torch-light" | "torch-dark" {
	try {
		if (win.parent !== win && win.parent.document.documentElement.dataset.colorScheme === "dark") return "torch-dark";
	} catch {
		// A page of another origin around it does not say its Theme.
	}
	return "torch-light";
}

/** Calls `onChange` at each change of Pi Roam's `data-color-scheme`, until the function it returns is called. */
export function watchHostTheme(win: Window, onChange: () => void): () => void {
	let observer: MutationObserver | null = null;
	try {
		if (win.parent !== win && typeof MutationObserver === "function") {
			observer = new MutationObserver(() => onChange());
			observer.observe(win.parent.document.documentElement, {
				attributes: true,
				attributeFilter: ["data-color-scheme"],
			});
		}
	} catch {
		observer = null;
	}
	return () => observer?.disconnect();
}

/**
 * Wires Walkr's theme selector to `store.local`: follows Pi Roam's Theme (`hostThemeOf`) until the person picks a theme
 * in Walkr's own menu, and syncs cross-tab changes on the person's scoped theme key.
 */
export function mountTheme(
	win: Window,
	store: PersonStore,
	normalizeTheme: (value: string | null | undefined) => string,
	themeKey = THEME_KEY,
): () => void {
	const pickers = [...win.document.querySelectorAll<HTMLSelectElement>("[data-theme-picker]")];
	const readSaved = () => store.local.getItem(themeKey);
	const apply = (value: string | null) => {
		const theme = value ? normalizeTheme(value) : normalizeTheme(hostThemeOf(win));
		win.document.documentElement.dataset.theme = theme;
		for (const picker of pickers) picker.value = theme;
	};
	apply(readSaved());

	const onChange = (event: Event) => {
		const theme = normalizeTheme((event.target as HTMLSelectElement).value);
		apply(theme);
		try {
			store.local.setItem(themeKey, theme);
		} catch {}
	};
	const onStorage = (event: StorageEvent) => {
		if (event.key === store.themeKey || event.key === null) {
			apply(event.key === null ? readSaved() : event.newValue);
		}
	};
	for (const picker of pickers) picker.addEventListener("change", onChange);
	win.addEventListener("storage", onStorage);
	const stopWatch = watchHostTheme(win, () => {
		if (!readSaved()) apply(null);
	});
	return () => {
		stopWatch();
		for (const picker of pickers) picker.removeEventListener("change", onChange);
		win.removeEventListener("storage", onStorage);
	};
}
