import type { PermissionKey } from "./permissions";

export interface FeatureActionItem {
  key: PermissionKey;
  label: string;
}

export interface FeatureCategorySpec {
  id:
    | "dashboard"
    | "contacts"
    | "conversations"
    | "broadcasts"
    | "automations"
    | "flows"
    | "ai_agents"
    | "templates"
    | "reports"
    | "settings";
  label: string;
  actions: FeatureActionItem[];
}

/**
 * Exact Feature Permissions registry required for Super Admin User Management
 * and Policy Summary.
 */
export const EXACT_FEATURE_CATEGORIES: FeatureCategorySpec[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    actions: [
      { key: "dashboard.view", label: "View" },
      { key: "dashboard.advanced", label: "Advanced dashboard" },
    ],
  },
  {
    id: "contacts",
    label: "Contacts",
    actions: [
      { key: "contacts.view", label: "View" },
      { key: "contacts.create", label: "Create" },
      { key: "contacts.edit", label: "Edit" },
      { key: "contacts.delete", label: "Delete" },
      { key: "contacts.import", label: "Import" },
      { key: "contacts.export", label: "Export" },
    ],
  },
  {
    id: "conversations",
    label: "Conversations",
    actions: [
      { key: "conversations.view", label: "View" },
      { key: "conversations.reply", label: "Reply" },
      { key: "conversations.assign", label: "Assign" },
      { key: "conversations.close", label: "Close" },
      { key: "conversations.delete", label: "Delete" },
    ],
  },
  {
    id: "broadcasts",
    label: "Broadcasts",
    actions: [
      { key: "campaigns.view", label: "View" },
      { key: "campaigns.create", label: "Create" },
      { key: "campaigns.edit", label: "Edit" },
      { key: "campaigns.delete", label: "Delete" },
      { key: "campaigns.send", label: "Send" },
    ],
  },
  {
    id: "automations",
    label: "Automations",
    actions: [
      { key: "automations.view", label: "View" },
      { key: "automations.create", label: "Create" },
      { key: "automations.edit", label: "Edit" },
      { key: "automations.delete", label: "Delete" },
      { key: "automations.execute", label: "Execute" },
    ],
  },
  {
    id: "flows",
    label: "Flows",
    actions: [
      { key: "flows.view", label: "View" },
      { key: "flows.create", label: "Create" },
      { key: "flows.edit", label: "Edit" },
      { key: "flows.delete", label: "Delete" },
      { key: "flows.publish", label: "Publish" },
    ],
  },
  {
    id: "ai_agents",
    label: "AI Agents",
    actions: [
      { key: "ai.view", label: "View" },
      { key: "ai.manage", label: "Manage" },
      { key: "ai.execute", label: "Execute" },
    ],
  },
  {
    id: "templates",
    label: "Templates",
    actions: [
      { key: "templates.view", label: "View" },
      { key: "templates.create", label: "Create" },
      { key: "templates.edit", label: "Edit" },
      { key: "templates.delete", label: "Delete" },
      { key: "templates.submit", label: "Submit" },
    ],
  },
  {
    id: "reports",
    label: "Reports",
    actions: [
      { key: "reports.view", label: "View" },
      { key: "reports.export", label: "Export" },
    ],
  },
  {
    id: "settings",
    label: "Settings",
    actions: [
      { key: "settings.view", label: "View" },
      { key: "settings.edit", label: "Edit" },
    ],
  },
];

export const ALL_EXACT_FEATURE_KEYS: PermissionKey[] =
  EXACT_FEATURE_CATEGORIES.flatMap((cat) => cat.actions.map((a) => a.key));

/**
 * Formats a flat array of permission keys into grouped category summaries
 * for the Policy Summary table, e.g.:
 * ["Dashboard – View, Advanced dashboard", "Contacts – View, Create"]
 */
export function formatPolicyFeatureGroups(keys: readonly string[]): string[] {
  const keySet = new Set(keys);
  const groups: string[] = [];

  for (const cat of EXACT_FEATURE_CATEGORIES) {
    const matchedLabels = cat.actions
      .filter((a) => keySet.has(a.key))
      .map((a) => a.label);
    if (matchedLabels.length > 0) {
      groups.push(`${cat.label} \u2013 ${matchedLabels.join(", ")}`);
    }
  }

  return groups;
}
