// Word-pattern risk classifier for dialog choices, copied from tenant-pi's owner-popup/rows.ts.

const RISK_PATTERNS = [
	/^\s*[*_`]*(?:drop|reset|force|stop|kill|restart|rotate|release|remove|rm|prune)(?=[*_`]*\b)/i,
	/\b(?:push|pushed|pushing|deploy|deployed|deploying|deployment|deployments|publish|published|publishing|reboot|rebooted|rebooting|shutdown|delete|deleted|deleting|deletion|truncate|truncated|truncating|truncation|purge|purged|purging|destroy|destroyed|destroying|wipe|wiped|wiping|overwrite|overwrote|overwritten|overwriting|revoke|revoked|revoking|revocation|uninstall|uninstalled|uninstalling|secret|secrets|credential|credentials|password|passwords|production)\b/i,
	/\b(?:cut|make|ship|tag|publish|create|approve|run|start)\s+(?:a\s+|the\s+|this\s+)?release\b|\brelease\s+(?:now|entry|to\b|it\b|this\b|v?\d)/i,
	/\b(?:remove|removed|removing|rm|prune|pruned|pruning)\s+[^\n.?!]{0,40}\b(?:branch|branches|tag|tags|data|secret|secrets|key|keys|token|tokens|credential|credentials|volume|volumes|database|databases|db|table|tables|schema|schemas|bucket|buckets|cluster|clusters|container|containers|service|services|backup|backups|snapshot|snapshots|user|users|prod|production)\b/i,
	/\bdrop(?:ped|ping)?\s+(?:(?:the|a|an|all|old|existing|stale|this|that)\s+)?(?:[\w-]+\s+){0,3}(?:table|tables|database|databases|db|schema|schemas|index|indexes|indices|column|columns|view|views|collection|collections|bucket|buckets|volume|volumes|branch|branches|tag|tags|data|backup|backups|snapshot|snapshots|user|users|role|roles|secret|secrets|key|keys|container|containers|pod|pods|cluster|clusters|queue|queues)\b/i,
	/\breset(?:ting)?\s+(?:(?:the|a|an|all|this|that)\s+)?(?:[\w-]+\s+){0,3}(?:hard|branch|branches|head|repo|repository|git|database|databases|db|table|tables|schema|schemas|state|data|password|passwords|secret|secrets|token|tokens|key|keys|credential|credentials|config|configuration|cluster|server|service|host|vm|node|volume|index|cache|migrations?)\b|\b(?:hard|factory)\s+reset\b|\bgit\s+reset\b/i,
	/\bforce[- ](?:push(?:ed|ing)?|delete|remove|drop|merge|reset|overwrite|recreate|rebuild|update|upgrade|reinstall|uninstall|stop|kill|restart|deploy|publish|release|sync|clean|prune|checkout)\b|(?:^|\s)--force(?=\s|$|[.,;?!])/i,
	/\b(?:stop(?:ped|ping)?|kill(?:ed|ing)?|restart(?:ed|ing)?)\s+(?:(?:the|a|an|all|this|that|old|stuck|hung|running|live|active)\s+)?(?:[\w-]+\s+){0,3}(?:service|services|server|servers|daemon|daemons|worker|workers|container|containers|pod|pods|cluster|clusters|runner|runners|node|nodes|host|hosts|vm|vms|machine|machines|database|databases|db|proxy|proxies|gateway|gateways|queue|queues|broker|brokers|process|processes|pid|pids|job|jobs|task|tasks|agent|agents|stack|stacks|instance|instances|unit|units|session|sessions|pane|panes|terminal|terminals|app|apps)\b|\bkill\s+-[A-Za-z0-9]+\b/i,
	/\b(?:rotate|rotated|rotating|rotation\s+of)\s+(?:(?:the|a|an|all|old|existing|this|that)\s+)?(?:[\w-]+\s+){0,3}(?:key|keys|secret|secrets|token|tokens|credential|credentials|cert|certs|certificate|certificates|password|passwords|passphrase|passphrases)\b|\b(?:key|keys|secret|secrets|token|tokens|credential|credentials|cert|certs|certificate|certificates|password|passwords|passphrase|passphrases)\s+rotation\b/i,
	/\brm\s+-[a-z]*[rf][a-z]*\b/i,
	/\b(?:make|making|made)\s+(?:[^\n.?!]{0,40}\s+)?public\b/i,
];

/** Returns whether `text` matches any destructive or external risk word pattern. */
export const isRiskyByWords = (text: string): boolean => RISK_PATTERNS.some((re) => re.test(text));

/** Returns whether a choice's label or description matches `isRiskyByWords`. */
export const isChoiceRisky = (label: string, description: string): boolean =>
	isRiskyByWords(label) || (description !== "" && isRiskyByWords(description));
