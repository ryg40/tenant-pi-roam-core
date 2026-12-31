// The example: an invented network, for a Pi without Architecture and for a first look.

import { GROUPS, isAcceleratorNamed, logoNamed, PLATFORM, type Thing, type Things } from "./things.ts";

type Row = readonly [name: string, kind: string, address?: string, model?: string, on?: string, more?: Partial<Thing>];

const NETWORK = GROUPS[0];
const GATEWAY = "UniFi Dream Machine Beast";

const [SWITCH, SWITCH_2, INDOOR, GARDEN] = ["UniFi Switch 24", "UniFi Switch 8", "UniFi U7 Pro", "UniFi U7 Outdoor"];
const [DATABASE, CACHE, PROXY, LOGIN] = ["PostgreSQL", "Redis", "Caddy", "Authentik"];

/** What a row has more: the link to `to` with its port, and the network. */
const on = (to: string, port = "", network = ""): Partial<Thing> => ({ connectedTo: [to], port, network });
const uses = (...connectedTo: readonly string[]): Partial<Thing> => ({ connectedTo });
const SERVERS: Partial<Thing> = { network: "Servers" };

const ROWS: Readonly<Record<string, readonly Row[]>> = {
	[NETWORK]: [
		["UniFi Dream Machine Beast", "Gateway", "192.0.2.1", "edge-gw-01"],
		[INDOOR, "Access point", "192.0.2.21", "ap-atrium", undefined, on(SWITCH, "2")],
		[GARDEN, "Access point", "192.0.2.22", "ap-garden", undefined, on(SWITCH, "3")],
		[SWITCH, "Switch", "192.0.2.2", "Core switch", undefined, on(GATEWAY)],
		[SWITCH_2, "Switch", "192.0.2.3", "Media corner", undefined, on(GATEWAY)],
		["Technitium DNS", "Container", "192.0.2.53", "dns-a", "atlas", SERVERS],
		["AdGuard Home", "Container", "192.0.2.54", "filter-01", "orion", SERVERS],
		["Tailscale", "App", "", "Remote access", "edge"],
		[PROXY, "App", "", "Reverse proxy", "edge"],
	],
	"Security Cameras": [
		["Amcrest IP8M-T2599EW", "Camera", "203.0.113.11", "cam-gate", undefined, on(SWITCH, "9", "Cameras")],
		["Amcrest ASH43", "Camera", "203.0.113.12", "cam-hall", undefined, on(INDOOR, "", "Cameras")],
		["Ring Video Doorbell", "Camera", "203.0.113.13", "cam-porch", undefined, on(SWITCH, "10", "Cameras")],
		["Frigate", "App", "203.0.113.2", "nvr-01", "orion"],
		["Coral Edge TPU", "Part", "", "Object detection", "orion"],
	],
	"Access and Secrets": [
		[LOGIN, "App", "", "Single sign-on", "edge", uses(DATABASE)],
		["HashiCorp Vault", "App", "", "Secrets", "edge"],
	],
	"AI and LLM": [
		["GeForce RTX 3090", "Part", "", "24 GB", "atlas"],
		["GeForce RTX 5070 Ti", "Part", "", "16 GB", "atlas"],
		["GeForce RTX 5060 Ti", "Part", "", "2 x 16 GB", "vega"],
		[
			"LiteLLM",
			"Container",
			"198.51.100.11",
			"Model gateway",
			"atlas",
			{ ...SERVERS, ...uses(DATABASE, CACHE, PROXY) },
		],
		["llama-swap", "Container", "198.51.100.12", "Local models", "atlas", SERVERS],
		["model-lab", "Virtual machine", "198.51.100.14", "GPU workspace", "vega", { ...SERVERS, logo: "ubuntu" }],
		["Ollama", "App", "", "Test models", "model-lab"],
	],
	"Agentic Development": [
		["Claude Code", "App", "", "Coding agents", "agents"],
		["Pi", "App", "", "Agent workspaces", "agents", uses(PROXY)],
		["agents", "Container", "198.51.100.30", "Workspace", "atlas", { ...SERVERS, logo: "linux" }],
		["Forgejo", "Container", "198.51.100.31", "Git and reviews", "vega", { ...SERVERS, ...uses(DATABASE, PROXY) }],
		["Docker", "App", "", "Container projects", "agents"],
		["SearXNG", "App", "", "Private web search", "agents", uses(CACHE)],
	],
	"Media and Personal Storage": [
		["media", "Container", "198.51.100.40", "Workspace", "orion", { ...SERVERS, logo: "docker" }],
		[
			"Immich",
			"Container",
			"198.51.100.41",
			"Photos and video",
			"orion",
			{ ...SERVERS, ...uses(DATABASE, CACHE, PROXY) },
		],
		["Nextcloud", "App", "", "File manager", "media", uses(DATABASE, PROXY)],
		["Lyrion Music Server", "App", "", "Whole-home music", "media"],
		["Karakeep", "App", "", "Bookmarks", "media"],
		["Synology DiskStation", "Storage", "192.0.2.30", "archive-01", undefined, on(SWITCH, "16")],
	],
	Backup: [["Proxmox Backup Server", "Server", "192.0.2.31", "backup-01", undefined, on(SWITCH, "17")]],
	[PLATFORM]: [
		[
			"atlas",
			"Server",
			"192.0.2.11",
			"Proxmox VE",
			undefined,
			{
				...on(SWITCH, "11"),
				...{ cpu: "Core Ultra 7 265K", memory: "128 GB", storage: "2 x 2 TB NVMe", logo: "proxmox" },
			},
		],
		[
			"orion",
			"Server",
			"192.0.2.12",
			"Proxmox VE",
			undefined,
			{ ...on(SWITCH, "12"), cpu: "Ryzen 7 7840HS", memory: "64 GB", storage: "2 TB NVMe", logo: "proxmox" },
		],
		[
			"vega",
			"Server",
			"192.0.2.13",
			"Proxmox VE",
			undefined,
			{ ...on(SWITCH, "13"), cpu: "Ryzen 9 9900X", memory: "96 GB", storage: "4 TB NVMe", logo: "proxmox" },
		],
		["edge", "Container", "198.51.100.5", "Workspace", "orion", { ...SERVERS, logo: "alpinelinux" }],
		[DATABASE, "Database", "198.51.100.51", "Databases", "atlas", SERVERS],
		[CACHE, "Database", "198.51.100.52", "Queues", "atlas", SERVERS],
	],
	"Smart Home": [
		["Homebridge", "Virtual machine", "198.51.100.242", "home-hub", "orion", { network: "Smart home" }],
		[
			"Philips Hue Bridge",
			"Smart home hub",
			"198.51.100.243",
			"Lighting",
			undefined,
			on(SWITCH_2, "2", "Smart home"),
		],
		["Nest Hub Max", "Smart home device", "", "2 displays", undefined, on(INDOOR, "", "Smart home")],
		["Govee Glide Hexa", "Smart home device", "", "Light panels", undefined, on(INDOOR, "", "Smart home")],
		["Anker SOLIX", "Appliance", "", "Home battery", undefined, { network: "Smart home" }],
	],
	"Consumer Devices": [
		["NVIDIA SHIELD TV", "Streaming box", "", "2 streamers", undefined, on(SWITCH_2, "3")],
		["LG webOS TV", "TV", "", "2 screens", undefined, on(SWITCH_2, "4")],
		["Pixel 10", "Phone", "", "Phone", undefined, on(INDOOR)],
		["iPhone 16", "Phone", "", "Phone", undefined, on(INDOOR)],
		["MacBook", "Laptop", "", "Laptop", undefined, on(INDOOR)],
		["Nintendo Switch", "Game console", "", "Console"],
	],
};

const all: readonly Thing[] = Object.entries(ROWS).flatMap(([group, rows]) =>
	rows.map(([name, kind, address = "", model = "", host, more]) => ({
		...{ id: name, name, kind, group, address, model, logo: logoNamed(name) },
		runsOn: host === undefined ? [] : [host],
		connectedTo: [],
		...{ network: "", port: "", system: "", cpu: "", memory: "", storage: "", role: "" },
		isAccelerator: isAcceleratorNamed(kind, name),
		...more,
	})),
);

/** The example network. */
export const EXAMPLE: Things = { title: "Halcyon Lab", shown: all, all };
