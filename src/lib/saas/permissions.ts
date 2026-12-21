/**
 * Operator permission catalogue and helpers.
 * Admins/owners always receive full capability; operators use member_permissions.
 */

export const PERMISSION_KEYS = [
  "dashboard.view",
  "dashboard.advanced",
  "contacts.view",
  "contacts.create",
  "contacts.edit",
  "contacts.delete",
  "contacts.import",
  "contacts.export",
  "conversations.view",
  "conversations.reply",
  "conversations.assign",
  "conversations.close",
  "conversations.delete",
  "messages.view",
  "messages.send",
  "messages.delete",
  "deals.view",
  "deals.create",
  "deals.edit",
  "deals.delete",
  "campaigns.view",
  "campaigns.create",
  "campaigns.edit",
  "campaigns.delete",
  "campaigns.send",
  "campaigns.manage",
  "automations.view",
  "automations.create",
  "automations.edit",
  "automations.delete",
  "automations.execute",
  "automations.manage",
  "flows.view",
  "flows.create",
  "flows.edit",
  "flows.delete",
  "flows.publish",
  "flows.manage",
  "ai.view",
  "ai.manage",
  "ai.execute",
  "templates.view",
  "templates.create",
  "templates.edit",
  "templates.delete",
  "templates.submit",
  "templates.manage",
  "reports.view",
  "reports.export",
  "settings.view",
  "settings.edit",
  "team.view",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export function isPermissionKey(value: string): value is PermissionKey {
  return (PERMISSION_KEYS as readonly string[]).includes(value);
}

export type PermissionCategory =
  | "dashboard"
  | "contacts"
  | "conversations"
  | "messages"
  | "deals"
  | "campaigns"
  | "automations"
  | "flows"
  | "ai"
  | "templates"
  | "reports"
  | "settings"
  | "team";

export interface PermissionDefinition {
  key: PermissionKey;
  name: string;
  description: string;
  category: PermissionCategory;
}

export const PERMISSION_CATALOGUE: PermissionDefinition[] = [
  { key: "contacts.view", name: "View contacts", description: "List and open contact records", category: "contacts" },
  { key: "contacts.create", name: "Create contacts", description: "Add new contacts", category: "contacts" },
  { key: "contacts.edit", name: "Edit contacts", description: "Update contact details", category: "contacts" },
  { key: "contacts.delete", name: "Delete contacts", description: "Remove contacts", category: "contacts" },
  { key: "contacts.export", name: "Export contacts", description: "Export contact lists", category: "contacts" },
  { key: "conversations.view", name: "View conversations", description: "Open the inbox and threads", category: "conversations" },
  { key: "conversations.assign", name: "Assign conversations", description: "Assign conversations to teammates", category: "conversations" },
  { key: "conversations.close", name: "Close conversations", description: "Close or reopen conversations", category: "conversations" },
  { key: "conversations.delete", name: "Delete conversations", description: "Delete conversation threads", category: "conversations" },
  { key: "messages.view", name: "View messages", description: "Read message history", category: "messages" },
  { key: "messages.send", name: "Send messages", description: "Send WhatsApp messages", category: "messages" },
  { key: "messages.delete", name: "Delete messages", description: "Delete messages where supported", category: "messages" },
  { key: "deals.view", name: "View deals", description: "View pipeline deals", category: "deals" },
  { key: "deals.create", name: "Create deals", description: "Create new deals", category: "deals" },
  { key: "deals.edit", name: "Edit deals", description: "Update deals and stages", category: "deals" },
  { key: "deals.delete", name: "Delete deals", description: "Remove deals", category: "deals" },
  { key: "campaigns.view", name: "View campaigns", description: "View broadcasts", category: "campaigns" },
  { key: "campaigns.create", name: "Create campaigns", description: "Create broadcasts", category: "campaigns" },
  { key: "campaigns.manage", name: "Manage campaigns", description: "Edit, pause, or delete broadcasts", category: "campaigns" },
  { key: "automations.view", name: "View automations", description: "View automation workflows", category: "automations" },
  { key: "automations.create", name: "Create automations", description: "Create automation workflows", category: "automations" },
  { key: "automations.manage", name: "Manage automations", description: "Edit or delete automations", category: "automations" },
  { key: "flows.view", name: "View flows", description: "View conversation flows", category: "flows" },
  { key: "flows.create", name: "Create flows", description: "Create conversation flows", category: "flows" },
  { key: "flows.manage", name: "Manage flows", description: "Edit, activate, or delete flows", category: "flows" },
  { key: "ai.view", name: "Use AI Assistant", description: "Use AI drafts and playground", category: "ai" },
  { key: "ai.manage", name: "Manage AI settings", description: "Configure AI provider and knowledge base", category: "ai" },
  { key: "templates.view", name: "View templates", description: "View WhatsApp message templates", category: "templates" },
  { key: "templates.manage", name: "Manage templates", description: "Submit, edit, or delete templates", category: "templates" },
  { key: "reports.view", name: "View reports", description: "View dashboard reports", category: "reports" },
  { key: "reports.export", name: "Export reports", description: "Export report data", category: "reports" },
  { key: "settings.view", name: "View settings", description: "Access workspace settings", category: "settings" },
  { key: "team.view", name: "View team", description: "See teammates on the account", category: "team" },
];

/** Safe defaults for newly invited operators — not full access. */
export const DEFAULT_OPERATOR_PERMISSIONS: PermissionKey[] = [
  "contacts.view",
  "contacts.create",
  "contacts.edit",
  "conversations.view",
  "conversations.assign",
  "conversations.close",
  "messages.view",
  "messages.send",
  "deals.view",
  "deals.create",
  "deals.edit",
  "campaigns.view",
  "flows.view",
  "ai.view",
  "templates.view",
  "reports.view",
  "team.view",
];

export const ALL_PERMISSIONS: PermissionKey[] = [...PERMISSION_KEYS];

export function permissionsByCategory(): Record<PermissionCategory, PermissionDefinition[]> {
  const groups = {} as Record<PermissionCategory, PermissionDefinition[]>;
  for (const def of PERMISSION_CATALOGUE) {
    if (!groups[def.category]) groups[def.category] = [];
    groups[def.category].push(def);
  }
  return groups;
}

/** Map legacy AccountRole capabilities onto permission keys for operators without grants. */
export function fallbackPermissionsForRole(
  role: "agent" | "viewer" | "admin" | "owner",
): PermissionKey[] {
  if (role === "owner" || role === "admin") return ALL_PERMISSIONS;
  if (role === "viewer") {
    return [
      "contacts.view",
      "conversations.view",
      "messages.view",
      "deals.view",
      "campaigns.view",
      "automations.view",
      "flows.view",
      "templates.view",
      "reports.view",
      "team.view",
    ];
  }
  // agent — same as defaults
  return [...DEFAULT_OPERATOR_PERMISSIONS];
}
