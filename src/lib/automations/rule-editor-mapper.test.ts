import { describe, expect, it } from 'vitest';
import type { Automation, Tag } from '@/types';
import {
  automationToDraft,
  draftToAutomationPayload,
  parseKeywordsInput,
  validateRuleDraft,
  type RuleEditorDraft,
} from './rule-editor-mapper';

const TAGS: Tag[] = [
  { id: 'tag-lead', user_id: 'u-1', name: 'New Lead', color: '#10b981', created_at: '' },
  { id: 'tag-vip', user_id: 'u-1', name: 'VIP', color: '#f59e0b', created_at: '' },
];

function makeDraft(overrides: Partial<RuleEditorDraft> = {}): RuleEditorDraft {
  return {
    name: 'Welcome Rule',
    description: 'Greets first-time senders',
    isActive: true,
    trigger: 'first_message',
    keywords: '',
    replyText: 'Hi {name}, thanks for messaging!',
    useTemplateOutside24h: false,
    templateName: '',
    templateLanguage: 'en_US',
    followUp: 'none',
    followUpTagId: '',
    followUpAgentId: '',
    followUpNote: '',
    hasAdvancedSteps: false,
    ...overrides,
  };
}

describe('automation rule-editor-mapper', () => {
  it('parses comma-separated keywords cleanly', () => {
    expect(parseKeywordsInput(' price, quote , , demo ')).toEqual([
      'price',
      'quote',
      'demo',
    ]);
  });

  it('validates required rule fields', () => {
    expect(validateRuleDraft(makeDraft({ name: '   ' }), TAGS)).toMatch(/title/i);
    expect(
      validateRuleDraft(makeDraft({ trigger: 'keyword_reply', keywords: ' , ' }), TAGS),
    ).toMatch(/keyword/i);
    expect(
      validateRuleDraft(
        makeDraft({ replyText: '', useTemplateOutside24h: false }),
        TAGS,
      ),
    ).toMatch(/reply/i);
    expect(
      validateRuleDraft(
        makeDraft({ useTemplateOutside24h: true, templateName: '' }),
        TAGS,
      ),
    ).toMatch(/template/i);
    expect(
      validateRuleDraft(makeDraft({ followUp: 'assign_member', followUpAgentId: '' }), TAGS),
    ).toMatch(/team member/i);
    expect(
      validateRuleDraft(makeDraft({ followUp: 'add_tag_new_lead' }), TAGS),
    ).toBeNull();
  });

  it('maps keyword trigger, reply, template toggle, and New Lead tag follow-up', () => {
    const payload = draftToAutomationPayload(
      makeDraft({
        trigger: 'keyword_reply',
        keywords: 'hi, hello',
        useTemplateOutside24h: true,
        templateName: 'welcome_template',
        templateLanguage: 'en_US',
        followUp: 'add_tag_new_lead',
      }),
      TAGS,
    );

    expect(payload.trigger_type).toBe('keyword_match');
    expect(payload.trigger_config).toEqual({
      keywords: ['hi', 'hello'],
      match_type: 'contains',
    });
    expect(payload.steps.map((s) => s.step_type)).toEqual([
      'send_message',
      'send_template',
      'add_tag',
    ]);
    expect(payload.steps[2].step_config).toEqual({ tag_id: 'tag-lead' });
  });

  it('wraps outside_hours rules in time_of_day condition and round-trips', () => {
    const payload = draftToAutomationPayload(
      makeDraft({
        trigger: 'outside_hours',
        followUp: 'internal_notification',
        followUpNote: 'After hours inquiry from {name}',
      }),
      TAGS,
    );

    expect(payload.trigger_type).toBe('new_message_received');
    expect(payload.steps).toHaveLength(1);
    expect(payload.steps[0].step_type).toBe('condition');
    expect(payload.steps[0].branches?.yes.map((s) => s.step_type)).toEqual([
      'send_message',
      'send_internal_notification',
    ]);

    const automation: Automation = {
      id: 'auto-1',
      account_id: 'acc-1',
      user_id: 'u-1',
      name: payload.name,
      description: payload.description ?? undefined,
      trigger_type: payload.trigger_type,
      trigger_config: payload.trigger_config,
      is_active: true,
      execution_count: 12,
      created_at: '',
      updated_at: '',
    };

    const draft = automationToDraft(automation, payload.steps, TAGS);
    expect(draft.trigger).toBe('outside_hours');
    expect(draft.replyText).toBe('Hi {name}, thanks for messaging!');
    expect(draft.followUp).toBe('internal_notification');
    expect(draft.followUpNote).toBe('After hours inquiry from {name}');
    expect(draft.hasAdvancedSteps).toBe(false);
  });

  it('wraps no_reply_24h rules in a 24h wait step', () => {
    const payload = draftToAutomationPayload(
      makeDraft({ trigger: 'no_reply_24h' }),
      TAGS,
    );
    expect(payload.trigger_type).toBe('new_message_received');
    expect(payload.steps[0]).toEqual({
      step_type: 'wait',
      step_config: { amount: 24, unit: 'hours' },
    });
    expect(payload.steps[1].step_type).toBe('send_message');
  });
});
