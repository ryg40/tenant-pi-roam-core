// A stand-in Jira Cloud server on 127.0.0.1 with invented DEMO tickets for tests and manual checks.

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
export type StandInMode = "normal" | "cut-write" | "repeat-key-400";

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
	{ id: 1, name: "Demo sprint board", type: "scrum", location: { projectKey: "DEMO", projectName: "Demo" } },
	{ id: 2, name: "Simple sprint board", type: "simple", location: { projectKey: "DEMO", projectName: "Demo" } },
	{ id: 3, name: "Simple flow board", type: "simple", location: { projectKey: "DEMO", projectName: "Demo" } },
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
		issue("DEMO-5", "Strip auth secrets", TYPES.bug, STATUSES.done, 2, ["security"], EPIC_PARENT, now, false),
		issue("DEMO-6", "Unmapped backlog item", TYPES.task, STATUSES.backlog, 1, [], undefined, now, false),
		{
			key: "DEMO-100",
			fields: {
				summary: "Core Platform",
				issuetype: TYPES.epic,
				status: STATUSES.progress,
				customfield_10017: "dark_purple",
				updated: now,
			},
		},
		{
			key: "DEMO-101",
			fields: {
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

function transitionsFor(key: string) {
	if (key === "DEMO-1") {
		return [
			{ id: "11", name: "Start work", to: STATUSES.progress, fields: {} },
			{ id: "21", name: "Send to review", to: STATUSES.review, fields: {} },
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

/** Starts a local stand-in Jira Cloud server on `127.0.0.1`. */
export async function startStandInJira(expectedAuth: string) {
	const asked: RecordedRequest[] = [];
	const issues = makeIssues();
	let mode: StandInMode = "normal";

	const handle = (req: RecordedRequest): Reply => {
		const auth = String(req.headers.authorization ?? "");
		if (mode === "repeat-key-400") {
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
		const { pathname, searchParams } = req.url;
		if (pathname === "/rest/agile/1.0/board" && req.method === "GET") {
			const start = Number(searchParams.get("startAt") ?? 0);
			const max = Number(searchParams.get("maxResults") ?? 50);
			const project = searchParams.get("projectKeyOrId");
			const filtered = project === null ? BOARDS : BOARDS.filter((board) => board.location?.projectKey === project);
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
		if (/^\/rest\/agile\/1\.0\/board\/\d+(?:\/sprint\/\d+)?\/issue$/.test(pathname) && req.method === "GET") {
			const jql = searchParams.get("jql") ?? "";
			const filtered = jql.includes("updated >=") ? [issues[2]] : issues;
			return { status: 200, json: { startAt: 0, maxResults: 100, total: filtered.length, issues: filtered } };
		}
		if (pathname === "/rest/api/3/project/DEMO/statuses" && req.method === "GET") {
			return {
				status: 200,
				json: Object.values(TYPES).map((type) => ({ ...type, statuses: Object.values(STATUSES) })),
			};
		}
		if (pathname === "/rest/api/3/field" && req.method === "GET") {
			return { status: 200, json: FIELDS };
		}
		if (pathname === "/rest/api/3/priority/search" && req.method === "GET") {
			return { status: 200, json: { values: PRIORITIES } };
		}
		if (pathname === "/rest/api/3/myself" && req.method === "GET") {
			return { status: 200, json: USERS[0] };
		}
		if (/^\/rest\/api\/3\/issue\/createmeta\/DEMO\/issuetypes\/\d+$/.test(pathname) && req.method === "GET") {
			return {
				status: 200,
				json: {
					fields: [
						{ fieldId: "priority", name: "Priority" },
						{ fieldId: "customfield_10016", name: "Story Points" },
					],
				},
			};
		}
		if (pathname === "/rest/api/3/user/assignable/search" && req.method === "GET") {
			return { status: 200, json: USERS };
		}
		const transitionsMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)\/transitions$/.exec(pathname);
		if (transitionsMatch !== null) {
			const key = transitionsMatch[1] ?? "";
			if (req.method === "GET") return { status: 200, json: { transitions: transitionsFor(key) } };
			if (req.method === "POST") return { status: 204 };
		}
		const commentMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)\/comment$/.exec(pathname);
		if (commentMatch !== null && req.method === "POST") {
			return { status: 201, json: { id: "c-new" } };
		}
		const issueMatch = /^\/rest\/api\/3\/issue\/(DEMO-\d+)$/.exec(pathname);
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
						transitions: transitionsFor(found.key),
					}
				: {};
			return { status: 200, json: { ...found, ...extra } };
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
