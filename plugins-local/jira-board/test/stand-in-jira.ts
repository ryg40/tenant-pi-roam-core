// A stand-in Jira server on 127.0.0.1, Cloud or Data Center, with invented DEMO tickets for tests and manual checks.

import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";

/** One recorded HTTP request received by the stand-in. */
export type RecordedRequest = {
	readonly method: string;
	readonly url: URL;
	readonly headers: IncomingMessage["headers"];
	readonly body: unknown;
};

/** Fault mode applied by the stand-in to incoming requests. */
export type StandInMode =
	| "normal"
	| "cut-write"
	| "repeat-key-400"
	| "busy-second-page"
	/** No project can be read by itself. */
	| "no-projects"
	/** Each new comment is public, whatever was asked for. */
	| "all-public";

/** The reads that Jira takes as a POST, because their question is long. */
const SEARCH = /\/(?:search|search\/jql|issue\/bulkfetch)$/;

/** The most tickets in one page. Jira can give fewer than a request asks for. */
const TICKETS_PER_PAGE = 3;

type Reply = { readonly status: number; readonly json?: unknown; readonly headers?: Record<string, string> } | "cut";

const STATUSES = {
	todo: { id: "1", name: "To Do", statusCategory: { key: "new" } },
	progress: { id: "2", name: "In Progress", statusCategory: { key: "indeterminate" } },
	review: { id: "3", name: "Review", statusCategory: { key: "indeterminate" } },
	done: { id: "4", name: "Done", statusCategory: { key: "done" } },
	backlog: { id: "99", name: "Backlog", statusCategory: { key: "new" } },
};

const TYPES = {
	story: { id: "10001", name: "Story", subtask: false, hierarchyLevel: 0 },
	bug: { id: "10002", name: "Bug", subtask: false, hierarchyLevel: 0 },
	task: { id: "10003", name: "Task", subtask: false, hierarchyLevel: 0 },
	epic: { id: "10004", name: "Epic", subtask: false, hierarchyLevel: 1 },
	subtask: { id: "10005", name: "Sub-task", subtask: true, hierarchyLevel: -1 },
};

const PRIORITIES = [
	{ id: "1", name: "Highest" },
	{ id: "2", name: "High" },
	{ id: "3", name: "Medium" },
	{ id: "4", name: "Low" },
	{ id: "5", name: "Lowest" },
];

/** The fields of a new ticket: all types have the first ones, and Jira refuses a task without the last one. */
const NEW_FIELDS = [
	{ fieldId: "summary", name: "Summary", required: true, hasDefaultValue: false, schema: { type: "string" } },
	{ fieldId: "priority", name: "Priority", schema: { type: "priority" }, allowedValues: PRIORITIES },
	{ fieldId: "customfield_10016", name: "Story Points", schema: { type: "number" } },
];
const TASK_FIELD = {
	fieldId: "customfield_10050",
	name: "Cost centre",
	required: true,
	hasDefaultValue: false,
	schema: { type: "string" },
};

const FIELDS = [
	{
		id: "customfield_10016",
		name: "Story Points",
		schema: { custom: "com.atlassian.jira.plugin.system.customfieldtypes:jsw-story-points" },
	},
	{ id: "customfield_10014", name: "Epic Link", schema: { custom: "com.pyxis.greenhopper.jira:gh-epic-link" } },
	{ id: "customfield_10017", name: "Epic Color", schema: { custom: "com.pyxis.greenhopper.jira:gh-epic-color" } },
	{
		id: "customfield_10018",
		name: "Issue color",
		schema: { custom: "com.atlassian.jira.plugin.system.customfieldtypes:jsw-issue-color" },
	},
	{
		id: "customfield_10021",
		name: "Flagged",
		schema: { custom: "com.atlassian.jira.plugin.system.customfieldtypes:multicheckboxes" },
	},
	{ id: "customfield_10019", name: "Rank", schema: { custom: "com.pyxis.greenhopper.jira:gh-lexo-rank" } },
];

const text = (words: string) => ({ type: "paragraph", content: [{ type: "text", text: words }] });
const cell = (type: "tableHeader" | "tableCell", words: string) => ({ type, content: [text(words)] });
const row = (...cells: unknown[]) => ({ type: "tableRow", content: cells });

const moment = (iso8601: string) => ({ iso8601, epochMillis: Date.parse(iso8601), friendly: "a time" });
const SPENT = { startTime: moment("2026-12-28T09:00:00+0000"), goalDuration: { millis: 14_400_000, friendly: "4h" } };
const running = (millis: number, state: { readonly breached?: boolean; readonly paused?: boolean } = {}) => ({
	completedCycles: [],
	ongoingCycle: {
		...{ ...SPENT, breached: false, paused: false, ...state },
		...{ breachTime: moment("2026-12-31T12:00:00+0000"), remainingTime: { millis, friendly: "some time" } },
	},
});
const doneAt = (iso8601: string, breached: boolean) => ({ ...SPENT, stopTime: moment(iso8601), breached });

const custom = (type: string, kind: string, items?: string) => ({ type, custom: kind, ...(items && { items }) });
const SELECT = "com.atlassian.jira.plugin.system.customfieldtypes:";
const SLA = custom("sd-servicelevelagreement", "com.atlassian.servicedesk:sd-sla-field");

/** The fields that a ticket shows and does not change, with their types. */
const SHOWN_FIELDS: readonly { readonly id: string; readonly name: string; readonly schema: Record<string, string> }[] =
	[
		{ id: "resolution", name: "Resolution", schema: { type: "resolution", system: "resolution" } },
		{ id: "resolutiondate", name: "Resolved", schema: { type: "datetime", system: "resolutiondate" } },
		{
			id: "customfield_10020",
			name: "Sprint",
			schema: custom("array", "com.pyxis.greenhopper.jira:gh-sprint", "json"),
		},
		{
			id: "customfield_10101",
			name: "Request Type",
			schema: custom("sd-customerrequesttype", "com.atlassian.servicedesk:vp-origin"),
		},
		{ id: "customfield_10102", name: "Time to resolution", schema: SLA },
		{ id: "customfield_10103", name: "Time to first response", schema: SLA },
		{ id: "customfield_10104", name: "Time to approve", schema: SLA },
		{ id: "customfield_10105", name: "Time to close", schema: SLA },
		{ id: "customfield_10106", name: "Time to review", schema: SLA },
		{
			id: "customfield_10110",
			name: "Request language",
			schema: custom("sd-request-lang", "com.atlassian.servicedesk:sd-request-language"),
		},
		{
			id: "customfield_10111",
			name: "Team",
			schema: custom("any", "com.atlassian.teams:rm-teams-custom-field-team"),
		},
		{ id: "customfield_10112", name: "Approvers", schema: custom("array", `${SELECT}multiuserpicker`, "user") },
		{ id: "customfield_10113", name: "Market", schema: custom("array", `${SELECT}multiselect`, "option") },
		{ id: "customfield_10114", name: "Planned start", schema: custom("date", `${SELECT}datepicker`) },
		{ id: "customfield_10115", name: "Planned end", schema: custom("datetime", `${SELECT}datetime`) },
		{ id: "customfield_10116", name: "Context", schema: custom("string", `${SELECT}textarea`) },
		{
			id: "customfield_10117",
			name: "Application ID of the system that this change is for",
			schema: custom("string", `${SELECT}textfield`),
		},
		// A type that nobody knows here.
		{ id: "customfield_10118", name: "Development", schema: custom("any", "com.example:summary") },
	];

/** What stands on the screen for changes of a ticket. All other ones of `SHOWN_FIELDS` can only be read. */
const EDITABLE: ReadonlySet<string> = new Set(["customfield_10113", "customfield_10116"]);

const options = (...values: readonly string[]) => values.map((value, at) => ({ id: String(at + 1), value }));
const named = (...names: readonly string[]) => names.map((name, at) => ({ id: String(at + 1), name }));

/** The fields that a person can change in DEMO-9, one of each kind, with their values there. */
const EDIT_FIELDS: readonly {
	readonly id: string;
	readonly name: string;
	readonly schema: Record<string, string>;
	readonly required?: boolean;
	readonly allowedValues?: readonly { readonly id: string }[];
	readonly value: unknown;
}[] = [
	{ id: "customfield_10201", name: "Reference", schema: custom("string", `${SELECT}textfield`), value: "quay-7" },
	{ id: "customfield_10203", name: "Effort", schema: custom("number", `${SELECT}float`), value: 0.5 },
	{ id: "customfield_10204", name: "Go-live", schema: custom("date", `${SELECT}datepicker`), value: "2027-01-15" },
	{
		id: "customfield_10205",
		name: "Release window",
		schema: custom("datetime", `${SELECT}datetime`),
		value: "2027-01-15T20:30:15.000+0100",
	},
	{
		id: "customfield_10206",
		name: "Category",
		schema: custom("option", `${SELECT}select`),
		allowedValues: options("Change", "Incident", "Service"),
		value: { id: "1", value: "Change" },
	},
	{
		id: "customfield_10207",
		name: "Hosting Product",
		schema: custom("array", `${SELECT}multiselect`, "option"),
		allowedValues: options("Virtual server", "Object storage", "Database"),
		// The second one is not offered any more.
		value: [
			{ id: "1", value: "Virtual server" },
			{ id: "9", value: "Bare metal" },
		],
	},
	{
		id: "components",
		name: "Components",
		schema: { type: "array", items: "component", system: "components" },
		allowedValues: named("Crane", "Gate"),
		value: [{ id: "1", name: "Crane" }],
	},
	{
		id: "customfield_10208",
		name: "Systems",
		schema: custom("array", `${SELECT}labels`, "string"),
		value: ["dock", "gate"],
	},
	{ id: "customfield_10209", name: "Reviewer", schema: custom("user", `${SELECT}userpicker`), value: "acc-ada" },
	{ id: "customfield_10202", name: "Acceptance Criteria", schema: custom("string", `${SELECT}textarea`), value: null },
	{
		id: "customfield_10212",
		name: "Risk",
		schema: custom("option", `${SELECT}select`),
		required: true,
		allowedValues: options("Low", "High"),
		value: { id: "1", value: "Low" },
	},
];

/** The epic, which Cloud has as the parent. */
const PARENT_FIELD = { id: "parent", name: "Parent", schema: { type: "issuelink", system: "parent" } };
/** The epic of Data Center. */
const EPIC_LINK = {
	id: "customfield_10014",
	name: "Epic Link",
	schema: { type: "any", custom: "com.pyxis.greenhopper.jira:gh-epic-link" },
};

/** `value` as Jira gives it back: a choice, a person and a parent with their names. */
function keptValue(id: string, value: unknown): unknown {
	if (id === "parent") return EPICS.find(({ key }) => key === (value as { key?: string } | null)?.key);
	const known = [...(EDIT_FIELDS.find((one) => one.id === id)?.allowedValues ?? []), { id: "9", value: "Bare metal" }];
	const whole = (one: unknown) => known.find((each) => each.id === (one as { id?: string } | null)?.id) ?? one;
	const { accountId, name } = (value ?? {}) as { accountId?: string; name?: string };
	if (accountId !== undefined) return USERS.find((user) => user.accountId === accountId);
	if (name !== undefined) return { name, displayName: name };
	return Array.isArray(value) ? value.map(whole) : whole(value);
}

/** The values of a finished ticket, those of an open request, and those in forms that nobody knows. */
const SHOWN_VALUES = {
	finished: (isCloud: boolean) => ({
		resolution: { id: "10000", name: "Done" },
		resolutiondate: "2026-12-20T10:29:29.908+0000",
		customfield_10020: isCloud
			? [
					{ id: 40, name: "Sprint 40", state: "closed", boardId: 1, startDate: "2026-11-17T08:00:00.000Z" },
					{ id: 42, name: "Sprint 42", state: "active", boardId: 1, startDate: "2026-12-15T08:00:00.000Z" },
					{ id: 41, name: "Sprint 41", state: "closed", boardId: 1, startDate: "2026-12-01T08:00:00.000Z" },
				]
			: [
					"com.atlassian.greenhopper.service.sprint.Sprint@a29f07[rapidViewId=1,state=CLOSED,name=Dock, part 1,startDate=2026-12-01T08:00:00.000Z,endDate=<null>,completeDate=<null>,id=41]",
					"com.atlassian.greenhopper.service.sprint.Sprint@a29f08[id=43,rapidViewId=<null>,state=FUTURE,name=Dock [2],startDate=<null>,goal=]",
				],
		customfield_10111: { id: "36885b3c", name: "Harbour team", title: "Harbour team", isShared: true },
		customfield_10112: isCloud ? USERS.slice(0, 2) : USERS.slice(0, 2).map((user) => ({ ...user, name: "x" })),
		customfield_10113: [
			{ id: "1", value: "Benelux" },
			{ id: "2", value: "Nordics" },
		],
		customfield_10114: "2026-12-24",
		customfield_10115: "2026-12-24T10:29:29.908+0100",
		customfield_10116: isCloud
			? {
					type: "doc",
					version: 1,
					content: [
						text("The dock has two servers."),
						{
							type: "table",
							content: [
								row(cell("tableHeader", "Env"), cell("tableHeader", "Host")),
								row(cell("tableCell", "Test"), cell("tableCell", "dock-test")),
							],
						},
					],
				}
			: "The dock has two servers.\n||Env||Host||\n|Test|dock-test|",
		customfield_10117:
			"app-0042-with-a-long-name-that-has-no-space-in-it-and-goes-on-for-more-than-one-line-of-the-panel-000001",
	}),
	request: {
		resolution: null,
		resolutiondate: null,
		customfield_10101: {
			currentStatus: { status: "Waiting for support" },
			requestType: { id: 62, name: "Get IT help", serviceDeskId: 15 },
		},
		customfield_10102: running(10_800_000),
		customfield_10103: running(5_400_000, { paused: true }),
		customfield_10104: running(-4_500_000, { breached: true }),
		// The newest cycle does not stand last.
		customfield_10105: {
			completedCycles: [doneAt("2026-12-29T09:00:00+0000", false), doneAt("2026-12-28T10:00:00+0000", true)],
		},
		customfield_10106: { completedCycles: [doneAt("2026-12-28T10:00:00+0000", true)] },
		customfield_10110: { languageCode: "en", displayName: "English" },
	},
	unknown: {
		resolution: { code: 7 },
		resolutiondate: "2026-02-30T10:29:29.908+0000",
		customfield_10020: ["Sprint 9", { id: 1, name: "Sprint 1", state: "paused" }, 7],
		customfield_10101: { portal: 3 },
		customfield_10102: { errorMessage: "metric not found" },
		// The time that runs has no readable rest. The one before it was kept.
		customfield_10103: {
			completedCycles: [doneAt("2026-12-28T10:00:00+0000", false)],
			ongoingCycle: { paused: true, remainingTime: "3h" },
		},
		customfield_10110: { lang: { code: "en" } },
		customfield_10111: [[{}]],
		customfield_10112: { list: [] },
		// The only one that is known.
		customfield_10113: [{ id: "1", value: "Benelux" }],
		customfield_10114: "2026-02-30",
		customfield_10115: 42,
		customfield_10116: { type: "table", content: "none" },
	},
};

const USERS = [
	{ accountId: "acc-mo", accountType: "atlassian", displayName: "Mo Example", emailAddress: "mo@example.com" },
	{ accountId: "acc-ada", accountType: "atlassian", displayName: "Ada Example", emailAddress: "ada@example.com" },
	{ accountId: "acc-bot", accountType: "app", displayName: "Bot App", emailAddress: "bot@example.com" },
];

const BOARDS = [
	{
		id: 1,
		name: "Demo sprint board",
		type: "scrum",
		location: { projectId: 10000, projectKey: "DEMO", projectName: "Demo" },
	},
	{
		id: 2,
		name: "Simple sprint board",
		type: "simple",
		location: { projectId: 10000, projectKey: "DEMO", projectName: "Demo" },
	},
	{
		id: 3,
		name: "Simple flow board",
		type: "simple",
		location: { projectId: 10000, projectKey: "DEMO", projectName: "Demo" },
	},
	{ id: 4, name: "Unlocated board", type: "kanban" },
	{
		id: 5,
		name: "Help desk board",
		type: "kanban",
		location: { projectId: 20000, projectKey: "HELP", projectName: "Help desk" },
	},
];

/** The second one has customers. */
const PROJECTS = [
	{ id: "10000", key: "DEMO", name: "Demo", projectTypeKey: "software", style: "classic" },
	{ id: "20000", key: "HELP", name: "Help desk", projectTypeKey: "service_desk", style: "classic" },
];

/** The tickets that a customer made. The other ones of the project are no request for the API of the service desk. */
const REQUESTS = new Set(["HELP-1", "HELP-3"]);

/** The property that says who reads a comment. Jira keeps one with another name and does nothing with it. */
const AUDIENCE = "sd.public.comment";

const audienceMark = (isInternal: boolean) => [{ key: AUDIENCE, value: { internal: isInternal } }];

/** A comment of the help desk as it is kept: `properties` go out only where Jira gives them. */
const said = (id: string, by: number, created: string, text: string, isInternal: boolean) => ({
	...{ id, author: USERS[by], created, properties: audienceMark(isInternal) },
	body: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
});

const CONFIG = {
	columnConfig: {
		columns: [
			{ name: "To Do", statuses: [{ id: "1" }] },
			{ name: "In Progress", min: 1, max: 5, statuses: [{ id: "2" }] },
			{ name: "Review", max: 3, statuses: [{ id: "3" }] },
			{ name: "Done", statuses: [{ id: "4" }] },
		],
	},
	estimation: { field: { fieldId: "customfield_10016" } },
	ranking: { rankCustomFieldId: 10019 },
};

const SPRINT = {
	id: 42,
	name: "Sprint 42",
	goal: "Ship client",
	state: "active",
	startDate: "2026-12-15T08:00:00.000+0000",
	endDate: "2026-12-29T08:00:00.000+0000",
};

const EPIC_PARENT = {
	key: "DEMO-100",
	fields: {
		summary: "Core Platform",
		issuetype: TYPES.epic,
		status: STATUSES.progress,
	},
};

/** An epic without tickets: the other one that a ticket can get. */
const OTHER_EPIC = {
	key: "DEMO-200",
	fields: { summary: "Harbour", issuetype: TYPES.epic, status: STATUSES.progress },
};
const EPICS = [EPIC_PARENT, OTHER_EPIC];

function makeIssues() {
	const now = new Date().toISOString();
	return [
		issue("DEMO-1", "Implement REST core", TYPES.story, STATUSES.todo, 3, ["api"], EPIC_PARENT, now, false),
		issue("DEMO-2", "Fix retry backoff", TYPES.bug, STATUSES.todo, 2, ["bug"], EPIC_PARENT, now, true),
		issue("DEMO-3", "Parse ADF tables", TYPES.task, STATUSES.progress, 5, ["adf"], EPIC_PARENT, now, false),
		issue("DEMO-4", "Convert wiki quotes", TYPES.task, STATUSES.review, 1, ["wiki"], EPIC_PARENT, now, false),
		issue("DEMO-6", "Unmapped backlog item", TYPES.task, STATUSES.backlog, 1, [], undefined, now, false),
		{
			key: "DEMO-100",
			fields: {
				project: { id: "10000" },
				summary: "Core Platform",
				issuetype: TYPES.epic,
				status: STATUSES.progress,
				customfield_10017: "dark_purple",
				updated: now,
			},
		},
		// A card on the last page: a read that stops one page early loses it.
		issue("DEMO-5", "Strip auth secrets", TYPES.bug, STATUSES.done, 2, ["security"], EPIC_PARENT, now, false),
		{
			key: "DEMO-101",
			fields: {
				project: { id: "10000" },
				summary: "Subtask ignored on board",
				issuetype: TYPES.subtask,
				status: STATUSES.todo,
				updated: now,
			},
		},
	];
}

/** The tickets that no board shows: they are done for long, or an epic without a card. */
const OFF_BOARD = new Set(["DEMO-7", "DEMO-8", "DEMO-9", OTHER_EPIC.key]);

/**
 * A finished ticket with a value of each kind, one with values in forms that nobody knows, and one whose fields a person
 * can change.
 */
function makeOldIssues(isCloud: boolean) {
	const old = "2026-12-20T10:29:29.908+0000";
	const seven = issue("DEMO-7", "Move the dock", TYPES.bug, STATUSES.done, 0.5, ["dock"], EPIC_PARENT, old, false);
	const eight = issue("DEMO-8", "Ask the new plugin", TYPES.task, STATUSES.done, 1, [], undefined, old, false);
	const parent = isCloud ? EPIC_PARENT : undefined;
	const nine = issue("DEMO-9", "Extend the quay", TYPES.story, STATUSES.progress, 3, ["quay"], parent, old, false);
	const reviewer = isCloud ? USERS[1] : { name: "ada", displayName: "Ada Example" };
	const values = {
		...Object.fromEntries(EDIT_FIELDS.map(({ id, value }) => [id, value])),
		customfield_10209: reviewer,
		...(!isCloud && { customfield_10014: "DEMO-100" }),
	};
	return [
		{ ...OTHER_EPIC, fields: { ...OTHER_EPIC.fields, project: { id: "10000" }, updated: old } },
		{ ...seven, fields: { ...seven.fields, ...SHOWN_VALUES.finished(isCloud) } },
		{ ...eight, fields: { ...eight.fields, ...SHOWN_VALUES.unknown } },
		{ ...nine, fields: { ...nine.fields, ...values, customfield_10117: "contract-12" } },
	];
}

/** The tickets of the help desk: two of a customer, the second one with all time limits, and one that the team made. */
function makeHelpIssues() {
	const now = new Date().toISOString();
	const project = { id: "20000" };
	const request = issue(
		"HELP-1",
		"The printer prints blank pages",
		TYPES.task,
		STATUSES.todo,
		1,
		[],
		undefined,
		now,
		false,
	);
	const limited = issue("HELP-3", "Laptop does not start", TYPES.task, STATUSES.todo, 1, [], undefined, now, false);
	const own = issue("HELP-2", "Order new toner", TYPES.task, STATUSES.progress, 1, [], undefined, now, false);
	const comments = [
		said("c1", 1, "2026-12-29T09:00:00.000+0000", "We look at your printer today.", false),
		said("c2", 0, "2026-12-29T10:00:00.000+0000", "The drum is old. Ask the supplier for a price first.", true),
	];
	return [
		{ ...request, fields: { ...request.fields, project, comment: { total: comments.length, comments } } },
		{ ...own, fields: { ...own.fields, project, comment: { total: 0, comments: [] } } },
		{
			...limited,
			fields: { ...limited.fields, ...SHOWN_VALUES.request, project, comment: { total: 0, comments: [] } },
		},
	];
}

function issue(
	key: string,
	summary: string,
	issuetype: (typeof TYPES)[keyof typeof TYPES],
	status: (typeof STATUSES)[keyof typeof STATUSES],
	points: number,
	labels: readonly string[],
	parent: unknown,
	updated: string,
	flagged: boolean,
) {
	return {
		key,
		fields: {
			project: { id: "10000" },
			summary,
			issuetype,
			status,
			priority: PRIORITIES[1],
			assignee: USERS[0],
			reporter: USERS[1],
			labels,
			parent,
			subtasks: [
				{
					key: `${key}-S1`,
					fields: { summary: "Check edge case", issuetype: TYPES.subtask, status: STATUSES.done },
				},
			],
			duedate: "2026-12-30",
			statuscategorychangedate: updated,
			created: "2026-12-10T09:00:00.000+0000",
			updated,
			comment: {
				total: 1,
				comments: [
					{
						id: "c1",
						author: USERS[1],
						created: updated,
						body: {
							type: "doc",
							version: 1,
							content: [{ type: "paragraph", content: [{ type: "text", text: "Looks good." }] }],
						},
					},
				],
			},
			issuelinks: [
				{
					type: { name: "Blocks", outward: "blocks", inward: "is blocked by" },
					outwardIssue: {
						key: "DEMO-5",
						fields: { summary: "Strip auth secrets", issuetype: TYPES.bug, status: STATUSES.done },
					},
				},
			],
			description: {
				type: "doc",
				version: 1,
				content: [
					{ type: "paragraph", content: [{ type: "text", text: `Details for ${key}.` }] },
					{
						type: "paragraph",
						content: [
							{
								type: "text",
								text: "Unsafe link",
								marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
							},
						],
					},
				],
			},
			timespent: 3600,
			timeoriginalestimate: 7200,
			customfield_10016: points,
			customfield_10021: flagged ? [{ value: "Impediment" }] : [],
		},
	};
}

/** The ways of a ticket. DEMO-1 comes to Done only over Review, which offers its labels, and from there Jira asks for a reason. */
function transitionsFor(key: string, status: string) {
	if (key === "DEMO-1" && status === STATUSES.review.id) {
		const reason = { name: "Reason", required: true, hasDefaultValue: false, schema: { type: "string" } };
		return [
			{ id: "11", name: "Work again", to: STATUSES.progress, fields: {} },
			{ id: "51", name: "Finish", to: STATUSES.done, fields: { customfield_10060: reason } },
		];
	}
	if (key === "DEMO-1") {
		const labels = { name: "Labels", required: false, schema: { type: "array", items: "string" } };
		return [
			{ id: "11", name: "Start work", to: STATUSES.progress, fields: {} },
			{ id: "21", name: "Send to review", to: STATUSES.review, fields: { labels } },
			{ id: "31", name: "Send to backlog", to: STATUSES.backlog, fields: {} },
		];
	}
	if (key === "DEMO-2") {
		return [
			{ id: "11", name: "Start work", to: STATUSES.progress, fields: {} },
			{ id: "31", name: "Send to backlog", to: STATUSES.backlog, fields: {} },
		];
	}
	return [
		{ id: "41", name: "Cancel as duplicate", to: STATUSES.done, fields: {} },
		{ id: "42", name: "Complete", to: STATUSES.done, fields: {} },
	];
}

/** `labels` after the add and remove of an edit. */
function labelsAfter(labels: readonly string[], changes: readonly { add?: string; remove?: string }[]): string[] {
	const now = new Set(labels);
	for (const { add, remove } of changes) {
		if (add !== undefined) now.add(add);
		if (remove !== undefined) now.delete(remove);
	}
	return [...now];
}

/** A comment as the stand-in keeps it. */
type KeptComment = {
	readonly id: string;
	readonly author: unknown;
	readonly created: string;
	readonly body: unknown;
	readonly properties?: readonly { readonly key: string; readonly value: { readonly internal: boolean } }[];
};

const isWrite = ({ method, url }: RecordedRequest) => method !== "GET" && !SEARCH.test(url.pathname);

/** Starts a local stand-in Jira on `127.0.0.1`. Its Cloud has the calls that stay after 30 January 2027 only. */
export async function startStandInJira(expectedAuth: string, way: "cloud" | "data-center" = "cloud") {
	const asked: RecordedRequest[] = [];
	// biome-ignore lint/suspicious/noExplicitAny: the fields of Jira, which a test and a write change.
	const issues: { readonly key: string; readonly fields: any }[] = [
		...makeIssues(),
		...makeOldIssues(way === "cloud"),
		...makeHelpIssues(),
	];
	let mode: StandInMode = "normal";
	/** The keys of the tickets that nobody can change. */
	let closed: readonly string[] = [];
	/** The new keys of tickets that moved: Jira answers to the key of before too. */
	const moved = new Map<string, string>();
	/** Gets the answer to the next write, to give it later. */
	let hold: ((answer: () => void) => void) | undefined;

	/** Without the property a comment is public. */
	const isPublicBy = (properties: KeptComment["properties"]) =>
		properties?.find(({ key }) => key === AUDIENCE)?.value.internal !== true;
	/** Keeps a new comment. */
	const keep = (fields: (typeof issues)[number]["fields"], body: unknown, properties: KeptComment["properties"]) => {
		const created = new Date().toISOString();
		const isInternal = mode !== "all-public" && !isPublicBy(properties);
		const comment: KeptComment = {
			...{ id: `c-new-${fields.comment.total}`, author: USERS[0], created, body },
			...(properties && { properties: audienceMark(isInternal) }),
		};
		fields.comment = { total: fields.comment.total + 1, comments: [...fields.comment.comments, comment] };
		fields.updated = created;
		return comment;
	};
	/** A comment as Jira gives it: Cloud says who reads it by `jsdPublic`, Data Center only by the property. */
	const outOf = ({ properties, ...rest }: KeptComment, hasMarks: boolean) =>
		way === "cloud" ? { ...rest, jsdPublic: isPublicBy(properties) } : { ...rest, ...(hasMarks && { properties }) };

	const handle = (req: RecordedRequest): Reply => {
		const auth = String(req.headers.authorization ?? "");
		// The read of the ticket before each write goes through: the write itself is what is refused.
		const isBeforeWrite = req.url.searchParams.get("fields")?.split(",").includes("project") === true;
		if (mode === "repeat-key-400" && !isBeforeWrite) {
			const encoded = auth.replace(/^Basic\s+/i, "");
			const pair = Buffer.from(encoded, "base64").toString("utf8");
			const [email = "", key = ""] = pair.split(":");
			return {
				status: 400,
				json: {
					errorMessages: [`Rejected header ${auth} pair ${pair} email ${email} key ${key}`],
					errors: {},
				},
			};
		}
		if (auth !== expectedAuth) {
			return { status: 401, json: { message: "Unauthorized" } };
		}
		if (mode === "cut-write" && (req.method === "POST" || req.method === "PUT")) {
			return "cut";
		}
		const { searchParams } = req.url;
		const pathname =
			way === "cloud" ? req.url.pathname : req.url.pathname.replace(/^\/rest\/api\/2\//, "/rest/api/3/");
		if (pathname === "/rest/agile/1.0/board" && req.method === "GET") {
			const start = Number(searchParams.get("startAt") ?? 0);
			const max = Number(searchParams.get("maxResults") ?? 50);
			const project = searchParams.get("projectKeyOrId");
			const filtered = BOARDS.filter(
				({ location }) =>
					project === null || location?.projectKey === project || String(location?.projectId) === project,
			);
			return {
				status: 200,
				json: { startAt: start, maxResults: max, isLast: true, total: filtered.length, values: filtered },
			};
		}
		const boardMatch = /^\/rest\/agile\/1\.0\/board\/(\d+)$/.exec(pathname);
		if (boardMatch !== null && req.method === "GET") {
			const found = BOARDS.find((board) => String(board.id) === boardMatch[1]);
			return found === undefined ? { status: 404 } : { status: 200, json: found };
		}
		if (/^\/rest\/agile\/1\.0\/board\/\d+\/configuration$/.test(pathname) && req.method === "GET") {
			return { status: 200, json: CONFIG };
		}
		const sprintMatch = /^\/rest\/agile\/1\.0\/board\/(\d+)\/sprint$/.exec(pathname);
		if (sprintMatch !== null && req.method === "GET") {
			if (sprintMatch[1] === "3") {
				return { status: 400, json: { errorMessages: ["The board does not support sprints"], errors: {} } };
			}
			return { status: 200, json: { isLast: true, values: [SPRINT] } };
		}
		if (/^\/rest\/agile\/1\.0\/board\/\d+\/epic$/.test(pathname) && req.method === "GET") {
			return {
				status: 200,
				json: {
					startAt: 0,
					maxResults: 50,
					isLast: true,
					values: [
						{
							id: 100,
							key: "DEMO-100",
							name: "Core Platform",
							summary: "Core Platform",
							color: { key: "color_7" },
							done: false,
						},
					],
				},
			};
		}
		const ticketsMatch = /^\/rest\/(agile|software)\/1\.0\/board\/(\d+)(?:\/sprint\/\d+)?\/issue$/.exec(pathname);
		if (ticketsMatch !== null && req.method === "GET") {
			if (way === "cloud" && ticketsMatch[1] === "agile") return { status: 410 };
			if (way === "data-center" && ticketsMatch[1] === "software") return { status: 404 };
			const jql = searchParams.get("jql") ?? "";
			const project = ticketsMatch[2] === "5" ? "20000" : "10000";
			const its = issues.filter(
				({ key }) => key.startsWith(project === "20000" ? "HELP-" : "DEMO-") && !OFF_BOARD.has(key),
			);
			const filtered = project === "10000" && jql.includes("updated >=") ? [issues[2]] : its;
			const token = searchParams.get("nextPageToken");
			const start =
				way === "cloud" ? Number(token?.replace("page-from-", "") ?? 0) : Number(searchParams.get("startAt"));
			if (mode === "busy-second-page" && start === TICKETS_PER_PAGE)
				return { status: 429, headers: { "Retry-After": "60" } };
			const end = start + TICKETS_PER_PAGE;
			const page = filtered.slice(start, end);
			if (way === "data-center")
				return {
					status: 200,
					json: { startAt: start, maxResults: TICKETS_PER_PAGE, total: filtered.length, issues: page },
				};
			const isLast = end >= filtered.length;
			return {
				status: 200,
				json: { isLast, issues: page, ...(isLast ? {} : { nextPageToken: `page-from-${end}` }) },
			};
		}
		if (pathname === "/rest/api/3/project" && req.method === "GET") return { status: 200, json: PROJECTS };
		if (pathname === "/rest/api/3/project/search" && req.method === "GET")
			return { status: 200, json: { isLast: true, total: PROJECTS.length, values: PROJECTS } };
		const projectMatch = /^\/rest\/api\/3\/project\/(\d+)$/.exec(pathname);
		if (projectMatch !== null && req.method === "GET") {
			const found = mode === "no-projects" ? undefined : PROJECTS.find(({ id }) => id === projectMatch[1]);
			return found === undefined ? { status: 404 } : { status: 200, json: found };
		}
		if (/^\/rest\/api\/3\/project\/[12]0000\/statuses$/.test(pathname) && req.method === "GET") {
			return {
				status: 200,
				json: Object.values(TYPES).map((type) => ({ ...type, statuses: Object.values(STATUSES) })),
			};
		}
		if (pathname === "/rest/api/3/field" && req.method === "GET") {
			return { status: 200, json: [...FIELDS, ...SHOWN_FIELDS] };
		}
		if (pathname === "/rest/api/3/myself" && req.method === "GET") {
			return { status: 200, json: USERS[0] };
		}
		if (/^\/rest\/api\/3\/issue\/createmeta\/[12]0000\/issuetypes$/.test(pathname) && req.method === "GET") {
			const types = Object.values(TYPES);
			return { status: 200, json: { total: types.length, [way === "cloud" ? "issueTypes" : "values"]: types } };
		}
		const typeMatch = /^\/rest\/api\/3\/issue\/createmeta\/[12]0000\/issuetypes\/(\d+)$/.exec(pathname);
		if (typeMatch !== null && req.method === "GET") {
			const fields = typeMatch[1] === TYPES.task.id ? [...NEW_FIELDS, TASK_FIELD] : NEW_FIELDS;
			return { status: 200, json: { total: fields.length, [way === "cloud" ? "fields" : "values"]: fields } };
		}
		if (pathname === "/rest/api/3/user/assignable/search" && req.method === "GET") {
			return { status: 200, json: USERS };
		}
		// The newest ticket of a type: the last one here.
		const newest = /^project = ([12])0000 AND issuetype = (\d+) /.exec(
			SEARCH.test(pathname) ? (req.body as { readonly jql: string }).jql : "",
		);
		if (newest !== null) {
			const [, project, type] = newest;
			const its = issues.filter(
				({ key, fields }) => key.startsWith(project === "1" ? "DEMO" : "HELP") && fields.issuetype.id === type,
			);
			return { status: 200, json: { issues: its.slice(-1), total: 1 } };
		}
		const transitionsMatch = /^\/rest\/api\/3\/issue\/((?:DEMO|HELP)-\d+)\/transitions$/.exec(pathname);
		if (transitionsMatch !== null) {
			const found = issues.find((one) => one.key === transitionsMatch[1]);
			if (found === undefined) return { status: 404 };
			const ways = transitionsFor(found.key, found.fields.status.id);
			if (req.method === "GET") return { status: 200, json: { transitions: ways } };
			const sent = req.body as { transition: { id: string }; fields?: Record<string, unknown> };
			const chosen = ways.find(({ id }) => id === sent.transition.id);
			const lacks = Object.entries(chosen?.fields ?? {}).filter(
				([id, { required }]) => required && sent.fields?.[id] === undefined,
			);
			if (chosen === undefined || lacks.length > 0) return { status: 400 };
			Object.assign(found.fields, { status: chosen.to }, sent.fields);
			return { status: 204 };
		}
		const commentMatch = /^\/rest\/api\/3\/issue\/((?:DEMO|HELP)-\d+)\/comment$/.exec(pathname);
		const ofComment = issues.find((one) => one.key === commentMatch?.[1]);
		if (ofComment !== undefined && req.method === "POST") {
			const { body, properties } = req.body as Pick<KeptComment, "body" | "properties">;
			return { status: 201, json: outOf(keep(ofComment.fields, body, properties), false) };
		}
		if (ofComment !== undefined && req.method === "GET") {
			const { total, comments } = ofComment.fields.comment as { total: number; comments: KeptComment[] };
			const start = Number(searchParams.get("startAt") ?? 0);
			const hasMarks = searchParams.get("expand") === "properties";
			return { status: 200, json: { total, comments: comments.slice(start).map((one) => outOf(one, hasMarks)) } };
		}
		const requestMatch = /^\/rest\/servicedeskapi\/request\/([A-Z]+-\d+)\/comment$/.exec(pathname);
		if (requestMatch !== null && req.method === "POST") {
			const found = issues.find((one) => one.key === requestMatch[1]);
			if (found === undefined || !REQUESTS.has(found.key)) return { status: 404 };
			const { body, public: isPublic } = req.body as { readonly body: string; readonly public?: unknown };
			if (typeof isPublic !== "boolean") return { status: 400, json: { errorMessages: ["public is missing"] } };
			const words = {
				type: "doc",
				version: 1,
				content: [{ type: "paragraph", content: [{ type: "text", text: body }] }],
			};
			const { id, properties } = keep(found.fields, words, audienceMark(!isPublic));
			return { status: 201, json: { id, body, public: isPublicBy(properties) } };
		}
		const issueMatch = /^\/rest\/api\/3\/issue\/((?:DEMO|HELP)-\d+)$/.exec(pathname);
		if (issueMatch !== null && req.method === "PUT") {
			const found = issues.find((one) => one.key === issueMatch[1]);
			if (found === undefined) return { status: 404 };
			const { fields, update } = req.body as {
				fields?: Record<string, unknown>;
				update?: { labels?: readonly { add?: string; remove?: string }[]; parent?: unknown };
			};
			for (const [id, value] of Object.entries(fields ?? {})) found.fields[id] = keptValue(id, value);
			if (update?.labels !== undefined) found.fields.labels = labelsAfter(found.fields.labels, update.labels);
			if (update?.parent !== undefined) found.fields.parent = undefined;
			return { status: 204 };
		}
		if (issueMatch !== null && req.method === "GET") {
			const found = issues.find((one) => one.key === issueMatch[1]);
			if (found === undefined) return { status: 404, json: { errorMessages: ["Not found"], errors: {} } };
			const expand = searchParams.get("expand") ?? "";
			const extra = expand.includes("changelog")
				? {
						changelog: {
							histories: [
								{
									id: "h1",
									author: USERS[0],
									created: "2026-12-20T10:00:00.000+0000",
									items: [
										{ field: "description", fromString: "old", toString: "new" },
										{ field: "status", fromString: "To Do", toString: "In Progress" },
									],
								},
							],
						},
						transitions: transitionsFor(found.key, found.fields.status.id),
					}
				: {};
			const { comment } = found.fields;
			const wanted = (searchParams.get("fields") ?? "*all").split(",");
			const isWanted = (id: string) =>
				!wanted.includes(`-${id}`) && (wanted.includes("*all") || wanted.includes(id));
			const its = [...SHOWN_FIELDS, ...EDIT_FIELDS].filter(({ id }) => isWanted(id));
			const ofEpic = way === "cloud" ? PARENT_FIELD : EPIC_LINK;
			const onScreen = [...SHOWN_FIELDS.filter(({ id }) => EDITABLE.has(id)), ...EDIT_FIELDS, ofEpic].filter(
				({ id }) =>
					!closed.includes(found.key) &&
					(found.key === "DEMO-9" || (EDITABLE.has(id) && Object.hasOwn(found.fields, id))),
			);
			const byId = (of: (field: (typeof its)[number]) => unknown) =>
				Object.fromEntries(its.map((field) => [field.id, of(field)]));
			const expanded = {
				...(expand.includes("names") && { names: byId(({ name }) => name) }),
				...(expand.includes("schema") && { schema: byId(({ schema }) => schema) }),
				...(expand.includes("editmeta") && {
					editmeta: {
						fields: Object.fromEntries(
							onScreen.map(({ id, name, schema, ...more }) => [id, { name, schema, required: false, ...more }]),
						),
					},
				}),
			};
			// As Jira does: a field that nobody asked for is not in the answer.
			const fields = {
				...Object.fromEntries(Object.entries(found.fields).filter(([id]) => isWanted(id))),
				...(isWanted("comment") &&
					comment && {
						comment: { ...comment, comments: comment.comments.map((one: KeptComment) => outOf(one, false)) },
					}),
			};
			return {
				status: 200,
				json: { ...found, fields, ...extra, ...expanded, key: moved.get(found.key) ?? found.key },
			};
		}
		return { status: 404, json: { errorMessages: [`Unknown ${req.method} ${pathname}`], errors: {} } };
	};

	const server = createServer((request, response) => {
		void (async () => {
			let text = "";
			for await (const piece of request) text += piece;
			const recorded: RecordedRequest = {
				method: request.method ?? "",
				url: new URL(request.url ?? "/", "http://stand-in"),
				headers: request.headers,
				body: text === "" ? undefined : JSON.parse(text),
			};
			asked.push(recorded);
			if (hold !== undefined && isWrite(recorded)) {
				const held = hold;
				hold = undefined;
				await new Promise<void>(held);
			}
			const reply = handle(recorded);
			if (reply === "cut") {
				request.socket.destroy();
				return;
			}
			response.writeHead(reply.status, { "Content-Type": "application/json", ...reply.headers });
			response.end(reply.json === undefined ? "" : JSON.stringify(reply.json));
		})();
	});
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return {
		url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		asked,
		/** What was sent that is no read. */
		written: () => asked.filter(isWrite),
		/** Holds the next write: once it is here, this gives what lets Jira answer it. */
		holdWrite: () =>
			new Promise<() => void>((resolve) => {
				hold = resolve;
			}),
		/** The fields of a ticket as Jira has them now, to look at and to change as somebody else would. */
		fieldsOf: (key: string) => issues.find((one) => one.key === key)?.fields,
		/** The comments of a ticket, each with whether the customer reads it. */
		commentsOf: (key: string) =>
			(issues.find((one) => one.key === key)?.fields.comment.comments as readonly KeptComment[]).map(
				({ body, properties }) => ({ body, isPublic: isPublicBy(properties) }),
			),
		/** Gives a ticket another key, as a move does. */
		move: (key: string, to: string) => void moved.set(key, to),
		setMode: (next: StandInMode) => {
			mode = next;
		},
		/** Closes only these tickets for changes. */
		setClosed: (keys: readonly string[]) => {
			closed = keys;
		},
		clearAsked: () => {
			asked.length = 0;
		},
		stop: () =>
			new Promise<void>((resolve) => {
				server.close(() => resolve());
				server.closeAllConnections();
			}),
	};
}
