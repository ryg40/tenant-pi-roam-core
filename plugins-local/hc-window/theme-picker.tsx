// The Theme of the person at the bottom of the right rail: Pi's own setting, the same as under Preferences.

import { Button } from "@earendil-works/elanor-react";
import { MyPreferences, readPreferenceValue } from "@earendil-works/pi-roam/v1/preferences";
import { CheckIcon, ComputerIcon, Menu, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages as chromeMessages, rememberedTheme, Theme } from "@earendil-works/pi-roam/v1/web/chrome";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ComponentType, memo, type ReactNode, useRef, useState } from "react";
import styles from "./edit-pages.module.css";
import { useOnline } from "./hold.ts";

/** The choices, in the order of the Preferences. */
const THEMES = ["system", "light", "dark"] as const;

type ThemeValue = (typeof THEMES)[number];

/** Pi offers no icon of a sun or a moon to plugins. */
const ICONS: Readonly<Record<ThemeValue, ComponentType>> = {
	system: ComputerIcon,
	light: () => (
		<Drawn>
			<circle cx="12" cy="12" r="4" />
			<path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" />
		</Drawn>
	),
	dark: () => (
		<Drawn>
			<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z" />
		</Drawn>
	),
};

/** What the hold of the Theme reads. */
const CURRENT = ["current"] as const;

/**
 * The Theme that counts now: until the preference answers and while it is away the one known last, as the page itself
 * does it, never the default in its place. And whether a choice can be saved now.
 */
function useTheme(): { readonly theme: ThemeValue; readonly canSave: boolean } {
	const hold = useHeld(MyPreferences, { key: Theme.name }, CURRENT);
	const online = useOnline();
	const [known, setKnown] = useState<ThemeValue>(rememberedTheme);
	const live = hold.kind === "ready" ? readPreferenceValue(Theme, hold.held.data.current) : undefined;
	if (live !== undefined && live !== known) setKnown(live);
	return { theme: live ?? known, canSave: live !== undefined && online };
}

/** The button with the Theme that counts now, and its menu. A choice is saved at once, and a refusal shows in the bar. */
export const ThemePicker = memo(function ThemePicker() {
	const { theme, canSave } = useTheme();
	const [, set] = usePreference(Theme);
	const { t } = useMessages(chromeMessages);
	const action = useAction();
	const [refusal, setRefusal] = useState<string>();
	/** The choice made last: the refusal of an earlier one says nothing any more. */
	const latest = useRef(0);
	const pick = async (next: ThemeValue) => {
		const mine = ++latest.current;
		setRefusal(undefined);
		const saved = await action.overlap((ctx) => set(next, ctx));
		if (mine === latest.current) setRefusal(saved.kind === "failed" ? saved.error : undefined);
	};
	const Icon = ICONS[theme];
	const label = `${t("theme")}: ${t(theme)}`;
	return (
		<>
			<output className={styles.note} data-hc-theme-said="">
				{refusal}
			</output>
			<Menu.Root>
				<Menu.Trigger
					render={
						<Button
							aria-label={label}
							className={styles.theme}
							data-hc-theme={theme}
							density="compact"
							hierarchy="tertiary"
							iconStart={<Icon />}
							title={label}
						/>
					}
				>
					<span className={styles.themeName}>{t(theme)}</span>
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="start" side="top" sideOffset={4}>
						<Menu.Popup data-hc-theme-menu="">
							<Menu.Group>
								<Menu.GroupLabel>{t("theme")}</Menu.GroupLabel>
								{THEMES.map((value) => {
									const Own = ICONS[value];
									return (
										<Menu.Item
											aria-checked={value === theme}
											className={styles.themeEntry}
											data-hc-to-theme={value}
											disabled={!canSave}
											endAdornment={value === theme ? <CheckIcon /> : undefined}
											icon={<Own />}
											key={value}
											onClick={() => void pick(value)}
											role="menuitemradio"
										>
											{t(value)}
										</Menu.Item>
									);
								})}
							</Menu.Group>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
		</>
	);
});

function Drawn({ children }: { readonly children: ReactNode }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			height="1em"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="1.8"
			viewBox="0 0 24 24"
			width="1em"
		>
			{children}
		</svg>
	);
}

/** Whether the menu is open. It is outside of the rail, so a press or a key in it is none beside the rail. */
export const isThemeMenuOpen = () => document.querySelector("[data-hc-theme-menu]:not([data-closed])") !== null;
