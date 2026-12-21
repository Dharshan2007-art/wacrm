import type {
  Automation,
  AutomationStepType,
  AutomationTriggerType,
  Tag,
} from '@/types';
import { browserTimeZone } from './time-of-day';

export type RuleTriggerOption =
  | 'first_message'
  | 'keyword_reply'
  | 'outside_hours'
  | 'no_reply_24h'
  | 'new_contact';

export type RuleFollowUpOption =
  | 'none'
  | 'add_tag_new_lead'
  | 'assign_member'
  | 'internal_notification';

export const RULE_TRIGGER_OPTIONS: { value: RuleTriggerOption; label: string }[] = [
  { value: 'first_message', label: 'First message from contact' },
  { value: 'keyword_reply', label: 'Customer replies with keyword' },
  { value: 'outside_hours', label: 'Outside business hours' },
  { value: 'no_reply_24h', label: 'No reply within 24h' },
  { value: 'new_contact', label: 'New contact created' },
];

export const RULE_FOLLOW_UP_OPTIONS: { value: RuleFollowUpOption; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'add_tag_new_lead', label: 'Add tag: New Lead' },
  { value: 'assign_member', label: 'Assign to team member' },
  { value: 'internal_notification', label: 'Send internal notification' },
];

export interface LoadedStepNode {
  id?: string;
  step_type: AutomationStepType;
  step_config: Record<string, unknown>;
  branches?: { yes: LoadedStepNode[]; no: LoadedStepNode[] };
}

export interface RuleEditorDraft {
  name: string;
  description: string;
  isActive: boolean;
  trigger: RuleTriggerOption;
  keywords: string;
  replyText: string;
  useTemplateOutside24h: boolean;
  templateName: string;
  templateLanguage: string;
  followUp: RuleFollowUpOption;
  followUpTagId: string;
  followUpAgentId: string;
  followUpNote: string;
  /** True when the rule contains extra/advanced steps outside the 3-step editor. */
  hasAdvancedSteps: boolean;
}

export function triggerOptionLabel(option: RuleTriggerOption): string {
  return RULE_TRIGGER_OPTIONS.find((o) => o.value === option)?.label ?? option;
}

export function deriveTriggerOptionFromAutomation(
  automation: Pick<Automation, 'trigger_type' | 'trigger_config'>,
  steps?: LoadedStepNode[],
): RuleTriggerOption {
  if (automation.trigger_type === 'first_inbound_message') return 'first_message';
  if (automation.trigger_type === 'keyword_match') return 'keyword_reply';
  if (automation.trigger_type === 'new_contact_created') return 'new_contact';
  if (automation.trigger_type === 'new_message_received' && steps && steps.length > 0) {
    const first = steps[0];
    if (
      first.step_type === 'condition' &&
      first.step_config?.subject === 'time_of_day'
    ) {
      return 'outside_hours';
    }
    if (
      first.step_type === 'wait' &&
      Number(first.step_config?.amount) === 24 &&
      first.step_config?.unit === 'hours'
    ) {
      return 'no_reply_24h';
    }
  }
  return 'first_message';
}

export function describeRuleTrigger(automation: Automation): string {
  switch (automation.trigger_type) {
    case 'first_inbound_message':
      return 'First message from contact';
    case 'keyword_match': {
      const cfg = automation.trigger_config as { keywords?: unknown } | null | undefined
      const kws = Array.isArray(cfg?.keywords)
        ? (cfg.keywords as string[])
        : [];
      return kws.length > 0
        ? `Keyword: ${kws.slice(0, 3).join(', ')}${kws.length > 3 ? '…' : ''}`
        : 'Customer replies with keyword';
    }
    case 'new_contact_created':
      return 'New contact created';
    case 'new_message_received':
      return automation.description?.toLowerCase().includes('hours') ||
        automation.name.toLowerCase().includes('office')
        ? 'Outside business hours'
        : 'Inbound message rule';
    case 'time_based':
      return 'Scheduled rule';
    case 'tag_added':
      return 'Tag added';
    case 'conversation_assigned':
      return 'Conversation assigned';
    case 'interactive_reply':
      return 'Interactive reply';
    default:
      return automation.trigger_type;
  }
}

export function parseKeywordsInput(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

export function automationToDraft(
  automation: Automation,
  steps: LoadedStepNode[],
  tags: Tag[],
): RuleEditorDraft {
  const trigger = deriveTriggerOptionFromAutomation(automation, steps);
  const triggerCfg = automation.trigger_config as { keywords?: unknown } | null | undefined;
  const kws = Array.isArray(triggerCfg?.keywords)
    ? (triggerCfg.keywords as string[]).join(', ')
    : '';

  // Unwrap trigger-envelope steps (time_of_day condition for outside_hours,
  // 24h wait for no_reply_24h) to inspect the inner reply + follow-up steps.
  let inner: LoadedStepNode[] = steps;
  let hasAdvancedSteps = false;

  if (
    trigger === 'outside_hours' &&
    steps[0]?.step_type === 'condition' &&
    steps[0].step_config?.subject === 'time_of_day'
  ) {
    inner = steps[0].branches?.yes ?? [];
    if (steps.length > 1 || (steps[0].branches?.no?.length ?? 0) > 0) {
      hasAdvancedSteps = true;
    }
  } else if (
    trigger === 'no_reply_24h' &&
    steps[0]?.step_type === 'wait' &&
    Number(steps[0].step_config?.amount) === 24 &&
    steps[0].step_config?.unit === 'hours'
  ) {
    inner = steps.slice(1);
  } else if (
    automation.trigger_type !== 'first_inbound_message' &&
    automation.trigger_type !== 'keyword_match' &&
    automation.trigger_type !== 'new_contact_created'
  ) {
    hasAdvancedSteps = true;
  }

  let replyText = '';
  let useTemplateOutside24h = false;
  let templateName = '';
  let templateLanguage = 'en_US';
  let followUp: RuleFollowUpOption = 'none';
  let followUpTagId = '';
  let followUpAgentId = '';
  let followUpNote = '';

  const knownStepTypes = new Set<AutomationStepType>([
    'send_message',
    'send_template',
    'add_tag',
    'assign_conversation',
    'send_internal_notification',
  ]);

  let sawMessage = false;
  let sawTemplate = false;
  let sawFollowUp = false;

  for (const step of inner) {
    if (!knownStepTypes.has(step.step_type)) {
      hasAdvancedSteps = true;
      continue;
    }
    if (step.step_type === 'send_message' && !sawMessage) {
      replyText = String(step.step_config?.text ?? '');
      sawMessage = true;
    } else if (step.step_type === 'send_template' && !sawTemplate) {
      useTemplateOutside24h = true;
      templateName = String(step.step_config?.template_name ?? '');
      templateLanguage = String(step.step_config?.language ?? 'en_US');
      sawTemplate = true;
    } else if (step.step_type === 'add_tag' && !sawFollowUp) {
      followUp = 'add_tag_new_lead';
      followUpTagId = String(step.step_config?.tag_id ?? '');
      sawFollowUp = true;
    } else if (step.step_type === 'assign_conversation' && !sawFollowUp) {
      followUp = 'assign_member';
      followUpAgentId = String(step.step_config?.agent_id ?? '');
      sawFollowUp = true;
    } else if (step.step_type === 'send_internal_notification' && !sawFollowUp) {
      followUp = 'internal_notification';
      followUpNote = String(step.step_config?.message ?? '');
      followUpAgentId = String(step.step_config?.recipient_user_id ?? '');
      sawFollowUp = true;
    } else {
      hasAdvancedSteps = true;
    }
  }

  if (followUp === 'add_tag_new_lead' && !followUpTagId) {
    const newLead = tags.find((t) => t.name.trim().toLowerCase() === 'new lead');
    if (newLead) followUpTagId = newLead.id;
  }

  return {
    name: automation.name,
    description: automation.description ?? '',
    isActive: automation.is_active,
    trigger,
    keywords: kws,
    replyText,
    useTemplateOutside24h,
    templateName,
    templateLanguage,
    followUp,
    followUpTagId,
    followUpAgentId,
    followUpNote,
    hasAdvancedSteps,
  };
}

export interface SerializedRulePayload {
  name: string;
  description: string | null;
  trigger_type: AutomationTriggerType;
  trigger_config: Record<string, unknown>;
  is_active: boolean;
  steps: LoadedStepNode[];
}

export function validateRuleDraft(
  draft: RuleEditorDraft,
  tags: Tag[],
): string | null {
  if (!draft.name.trim()) {
    return 'Rule title is required.';
  }
  if (draft.trigger === 'keyword_reply' && parseKeywordsInput(draft.keywords).length === 0) {
    return 'Enter at least one keyword for the keyword trigger.';
  }
  if (!draft.replyText.trim() && !(draft.useTemplateOutside24h && draft.templateName.trim())) {
    return 'Enter a reply message or select an approved template.';
  }
  if (draft.useTemplateOutside24h && !draft.templateName.trim()) {
    return 'Select an approved Meta template or turn off the template toggle.';
  }
  if (draft.followUp === 'add_tag_new_lead') {
    const resolvedTagId =
      draft.followUpTagId ||
      tags.find((t) => t.name.trim().toLowerCase() === 'new lead')?.id ||
      '';
    if (!resolvedTagId) {
      return 'Select a tag (or create a "New Lead" tag in Contacts) for the follow-up action.';
    }
  }
  if (draft.followUp === 'assign_member' && !draft.followUpAgentId) {
    return 'Choose a team member to assign conversations to.';
  }
  return null;
}

export function draftToAutomationPayload(
  draft: RuleEditorDraft,
  tags: Tag[],
): SerializedRulePayload {
  let trigger_type: AutomationTriggerType = 'first_inbound_message';
  let trigger_config: Record<string, unknown> = {};

  switch (draft.trigger) {
    case 'first_message':
      trigger_type = 'first_inbound_message';
      break;
    case 'keyword_reply':
      trigger_type = 'keyword_match';
      trigger_config = {
        keywords: parseKeywordsInput(draft.keywords),
        match_type: 'contains',
      };
      break;
    case 'outside_hours':
      trigger_type = 'new_message_received';
      break;
    case 'no_reply_24h':
      trigger_type = 'new_message_received';
      break;
    case 'new_contact':
      trigger_type = 'new_contact_created';
      break;
  }

  const innerSteps: LoadedStepNode[] = [];

  if (draft.replyText.trim()) {
    innerSteps.push({
      step_type: 'send_message',
      step_config: { text: draft.replyText.trim() },
    });
  }

  if (draft.useTemplateOutside24h && draft.templateName.trim()) {
    innerSteps.push({
      step_type: 'send_template',
      step_config: {
        template_name: draft.templateName.trim(),
        language: draft.templateLanguage.trim() || 'en_US',
      },
    });
  }

  if (draft.followUp === 'add_tag_new_lead') {
    const resolvedTagId =
      draft.followUpTagId ||
      tags.find((t) => t.name.trim().toLowerCase() === 'new lead')?.id ||
      '';
    if (resolvedTagId) {
      innerSteps.push({
        step_type: 'add_tag',
        step_config: { tag_id: resolvedTagId },
      });
    }
  } else if (draft.followUp === 'assign_member' && draft.followUpAgentId) {
    innerSteps.push({
      step_type: 'assign_conversation',
      step_config: { mode: 'specific', agent_id: draft.followUpAgentId },
    });
  } else if (draft.followUp === 'internal_notification') {
    innerSteps.push({
      step_type: 'send_internal_notification',
      step_config: {
        message: draft.followUpNote.trim() || `Rule "${draft.name.trim()}" triggered.`,
        recipient_user_id: draft.followUpAgentId || null,
      },
    });
  }

  let steps: LoadedStepNode[] = innerSteps;
  if (draft.trigger === 'outside_hours') {
    steps = [
      {
        step_type: 'condition',
        step_config: {
          subject: 'time_of_day',
          operand: '18:00-09:00',
          timezone: browserTimeZone(),
        },
        branches: { yes: innerSteps, no: [] },
      },
    ];
  } else if (draft.trigger === 'no_reply_24h') {
    steps = [
      {
        step_type: 'wait',
        step_config: { amount: 24, unit: 'hours' },
      },
      ...innerSteps,
    ];
  }

  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    trigger_type,
    trigger_config,
    is_active: draft.isActive,
    steps,
  };
}
