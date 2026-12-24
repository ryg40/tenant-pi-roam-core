// The page: its sections over one reading of the setup, and the kit's modules over a reading of their own.

import { ButtonLink, Container, Heading } from "@earendil-works/elanor-react";
import {
	type AppProps,
	ErrorLine,
	NotAvailable,
	useHeld,
	useLinkHref,
	useLinks,
	useMe,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useLayoutEffect } from "react";
import { AccountsPart, ExtensionsPart, HooksPart, ModulesPart } from "./facts-parts.tsx";
import { pathTo, SECTIONS, type Section, useOnline } from "./hold.ts";
import { messages } from "./messages.ts";
import { AgentSetup, KitModules, type Setup } from "./own.ts";
import { RolesPart } from "./roles-part.tsx";
import { SettingsPart } from "./settings-part.tsx";
import styles from "./setup-view.module.css";
import { SkillsPart } from "./skills-part.tsx";
import { Empty, NotRead, ReadAt, type SetupHeld } from "./states.tsx";

const READ = ["read"] as const;

/** Where a thing that is opened inside this app goes: to its own page. */
const DEFAULTS = { kind: "default" } as const;

/** The page. */
export function SetupView({ focus, route }: AppProps<Section>) {
	const links = useLinks();
	const me = useMe();
	useLayoutEffect(() => {
		if (focus !== null) links.replace(focus, DEFAULTS);
	}, [focus, links]);
	if (focus !== null || me === undefined) return null;
	if (me.kind !== "person" || !me.owner) return <NotAvailable />;
	return (
		<Container className={styles.page} data-setup={route.value}>
			<Sections shown={route.value} />
			{route.value === "modules" ? <ModulesShown /> : <SetupShown section={route.value} />}
		</Container>
	);
}

function Sections({ shown }: { readonly shown: Section }) {
	const linkHref = useLinkHref();
	const { t } = useMessages(messages);
	return (
		<header className={styles.head}>
			<Heading level={1} size={3}>
				{t("title")}
			</Heading>
			<nav aria-label={t("sections")} className={styles.sections}>
				{SECTIONS.map((section) => (
					<ButtonLink
						aria-current={section === shown ? "page" : undefined}
						data-setup-section={section}
						hierarchy={section === shown ? "secondary" : "tertiary"}
						href={linkHref(pathTo(section))}
						key={section}
					>
						{t(section)}
					</ButtonLink>
				))}
			</nav>
		</header>
	);
}

function SetupShown({ section }: { readonly section: Exclude<Section, "modules"> }) {
	const hold = useHeld(AgentSetup, {}, READ);
	const { t } = useMessages(messages);
	return (
		<WhenReady hold={hold}>
			{(held) => {
				const { read } = held.data;
				if (read.kind !== "read") return <NotRead held={held} read={read} reading={t("reading")} />;
				return (
					<>
						<ReadAt held={held} read={read} />
						{read.value.note === "" ? null : <p className={styles.note}>{read.value.note}</p>}
						<Part held={held} section={section} setup={read.value} />
					</>
				);
			}}
		</WhenReady>
	);
}

function Part({
	held,
	section,
	setup,
}: {
	readonly held: SetupHeld;
	readonly section: Exclude<Section, "modules">;
	readonly setup: Setup;
}) {
	switch (section) {
		case "skills":
			return <SkillsPart held={held} setup={setup} />;
		case "extensions":
			return <ExtensionsPart setup={setup} />;
		case "roles":
			return <RolesPart held={held} setup={setup} />;
		case "settings":
			return <SettingsPart held={held} setup={setup} />;
		case "accounts":
			return <AccountsPart setup={setup} />;
		case "hooks":
			return <HooksPart setup={setup} />;
	}
}

function ModulesShown() {
	const hold = useHeld(KitModules, {}, READ);
	const { t } = useMessages(messages);
	return (
		<WhenReady hold={hold}>
			{(held) => {
				const { read } = held.data;
				if (read.kind !== "read") return <NotRead held={held} read={read} reading={t("readingModules")} />;
				return (
					<>
						<ReadAt held={held} read={read} />
						<ModulesPart modules={read.value} />
					</>
				);
			}}
		</WhenReady>
	);
}

/** What `useHeld` gives, of which only `H` differs between the two readings. */
type HoldOf<H> =
	| { readonly kind: "loading" | "unavailable" }
	| { readonly kind: "failed"; readonly error: string }
	| { readonly kind: "ready"; readonly held: H };

/** What `children` draws of a hold once it is there; without a connection what it holds is old, so nothing of it. */
function WhenReady<H>({ hold, children }: { readonly hold: HoldOf<H>; readonly children: (held: H) => ReactNode }) {
	const online = useOnline();
	const { t } = useMessages(messages);
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return online ? children(hold.held) : <Empty title={t("pageOffline")} />;
	}
}
