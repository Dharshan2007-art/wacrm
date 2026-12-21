import {
  CreditCard,
  FileText,
  Inbox,
  KeyRound,
  LayoutGrid,
  PlugZap,
  Shield,
  User,
  UsersRound,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/**
 * Settings information architecture for the redesigned page.
 *
 * The URL query param stays `?tab=` (deep-linkable, and it keeps the
 * existing links in sidebar.tsx / header.tsx working).
 */
export const SETTINGS_SECTIONS = [
  'overview',
  'profile',
  'security',
  'whatsapp',
  'templates',
  'quick-replies',
  'inbox',
  'members',
  'subscription',
  'api',
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export const DEFAULT_SECTION: SettingsSection = 'overview';

/** Rail grouping. `adminOnly` items are hidden for non-admins. */
export interface SectionMeta {
  id: SettingsSection;
  label: string;
  icon: LucideIcon;
  group: 'top' | 'account' | 'workspace';
}

export const SECTION_META: Record<SettingsSection, SectionMeta> = {
  overview: { id: 'overview', label: 'Overview', icon: LayoutGrid, group: 'top' },
  profile: { id: 'profile', label: 'Your profile', icon: User, group: 'account' },
  security: { id: 'security', label: 'Login & security', icon: Shield, group: 'account' },
  whatsapp: { id: 'whatsapp', label: 'WhatsApp', icon: PlugZap, group: 'workspace' },
  templates: { id: 'templates', label: 'Templates', icon: FileText, group: 'workspace' },
  'quick-replies': { id: 'quick-replies', label: 'Quick replies', icon: Zap, group: 'workspace' },
  inbox: { id: 'inbox', label: 'Inbox', icon: Inbox, group: 'workspace' },
  members: { id: 'members', label: 'Team members', icon: UsersRound, group: 'workspace' },
  subscription: {
    id: 'subscription',
    label: 'Subscription',
    icon: CreditCard,
    group: 'workspace',
  },
  api: { id: 'api', label: 'API keys', icon: KeyRound, group: 'workspace' },
};

export const RAIL_GROUPS: { label: string | null; group: SectionMeta['group'] }[] = [
  { label: null, group: 'top' },
  { label: 'Account', group: 'account' },
  { label: 'Workspace', group: 'workspace' },
];

function isSection(value: string | null): value is SettingsSection {
  return !!value && (SETTINGS_SECTIONS as readonly string[]).includes(value);
}

/**
 * Resolve a raw `?tab=` value to a section. Legacy tabs from removed
 * settings sections fall back to Overview so old bookmarks do not
 * break. Anything unknown also falls back to the Overview landing.
 */
export function resolveSection(raw: string | null): SettingsSection {
  if (
    raw === 'tags' ||
    raw === 'custom-fields' ||
    raw === 'fields' ||
    raw === 'deals' ||
    raw === 'appearance'
  ) {
    return DEFAULT_SECTION;
  }
  if (isSection(raw)) return raw;
  return DEFAULT_SECTION;
}
