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
export type StandInMode = "normal" | "cut-write" | "repeat-key-400" | "busy-second-page";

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
	{ id: "customfield_10020", name: "Sprint", schema: { custom: "com.pyxis.greenhopper.jira:gh-sprint" } },
	{
		id: "customfield_10021",
		name: "Flagged",
		schema: { custom: "com.atlassian.jira.plugin.system.customfieldtypes:multicheckboxes" },
	},
	{ id: "customfield_10019", name: "Rank", schema: { custom: "com.pyxis.greenhopper.jira:gh-lexo-rank" } },
];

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
];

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

const isWrite = ({ method, url }: RecordedRequest) => method !== "GET" && !SEARCH.test(url.pathname);

/** Starts a local stand-in Jira on `127.0.0.1`. Its Cloud has the calls that stay after 30 January 2027 only. */
export async function startStandInJira(expectedAuth: string, way: "cloud" | "data-center" = "cloud") {
	const asked: RecordedRequest[] = [];
	// biome-ignore lint/suspicious/noExplicitAny: the fields of Jira, which a test and a write change.
	const issues: { readonly key: string; readonly fields: any }[] = makeIssues();
	let mode: StandInMode = "normal";
	/** The new keys of tickets that moved: Jira answers to the key of before too. */
	const moved = new Map<string, string>();
	/** Gets the answer to the next write, to give it later. */
	let hold: ((answer: () => void) => void) | undefined;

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
		const ticketsMatch = /^\/rest\/(agile|software)\/1\.0\/board\/\d+(?:\/sprint\/\d+)?\/issue$/.exec(pathname);
		if (ticketsMatch !== null && req.method === "GET") {
			if (way === "cloud" && ticketsMatch[1] === "agile") return { status: 410 };
			if (way === "data-center" && ticketsMatch[1] === "software") return { status: 404 };
			const jql = searchParams.get("jql") ?? "";
			const filtered = jql.includes("updated >=") ? [issues[2]] : issues;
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
		if (pathname === "/rest/api/3/project/10000/statuses" && req.method === "GET") {
			return {
				status: 200,
				json: Object.values(TYPES).map((type) => ({ ...type, statuses: Object.values(STATUSES) })),
			};
		}
		if (pathname === "/rest/api/3/field" && req.method === "GET") {
			return { status: 200, json: FIELDS };
		}
		if (pathname === "/rest/api/3/myself" && req.method === "GET") {
			return { status: 200, json: USERS[0] };
		}
		if (pathname === "/rest/api/3/issue/createmeta/10000/issuetypes" && req.method === "GET") {
			const types = Object.values(TYPES);
			return { status: 200, json: { total: types.length, [way === "cloud" ? "issueTypes" : "values"]: types } };
		}
		const typeMatch = /^\/rest\/api\/3\/issue\/createmeta\/10000\/issuetypes\/(\d+)$/.exec(pathname);
		if (typeMatch !== null && req.method === "GET") {
			const fields = typeMatch[1] === TYPES.task.id ? [...NEW_FIELDS, TASK_FIELD] : NEW_FIELDS;
			return { status: 200, json: { total: fields.length, [way === "cloud" ? "fields" : "values"]: fields } };
		}
		if (pathname === "/rest/api/3/user/assignable/search" && req.method === "GET") {
			return { status: 200, json: USERS };
		}
		const transitionsMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)\/transitions$/.exec(pathname);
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
		const commentMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)\/comment$/.exec(pathname);
		if (commentMatch !== null && req.method === "POST") {
			return { status: 201, json: { id: "c-new" } };
		}
		const issueMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)$/.exec(pathname);
		if (issueMatch !== null && req.method === "PUT") {
			const found = issues.find((one) => one.key === issueMatch[1]);
			if (found === undefined) return { status: 404 };
			const { fields, update } = req.body as {
				fields?: Record<string, unknown>;
				update?: { labels: readonly { add?: string; remove?: string }[] };
			};
			Object.assign(found.fields, fields);
			if (update !== undefined) found.fields.labels = labelsAfter(found.fields.labels, update.labels);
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
			return { status: 200, json: { ...found, ...extra, key: moved.get(found.key) ?? found.key } };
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
		/** Gives a ticket another key, as a move does. */
		move: (key: string, to: string) => void moved.set(key, to),
		setMode: (next: StandInMode) => {
			mode = next;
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
