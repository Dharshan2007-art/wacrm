'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  Zap,
  Plus,
  Search,
  Trash2,
  Loader2,
  AlertCircle,
  Clock,
  FileText,
  ExternalLink,
  Save,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import { useCan } from '@/hooks/use-can';
import { useTranslations } from 'next-intl';
import type { AccountMember, Automation, MessageTemplate, Tag } from '@/types';
import { fetchAccountMembers, memberLabel } from '@/lib/account/members';
import { Button } from '@/components/ui/button';
import { GatedButton } from '@/components/ui/gated-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  RULE_FOLLOW_UP_OPTIONS,
  RULE_TRIGGER_OPTIONS,
  automationToDraft,
  describeRuleTrigger,
  draftToAutomationPayload,
  validateRuleDraft,
  type LoadedStepNode,
  type RuleEditorDraft,
  type RuleFollowUpOption,
  type RuleTriggerOption,
} from '@/lib/automations/rule-editor-mapper';
import { cn } from '@/lib/utils';

type StatusFilter = 'all' | 'active' | 'off';

function blankDraft(tags: Tag[]): RuleEditorDraft {
  const newLead = tags.find((t) => t.name.trim().toLowerCase() === 'new lead');
  return {
    name: 'New Rule',
    description: '',
    isActive: false,
    trigger: 'first_message',
    keywords: '',
    replyText: '',
    useTemplateOutside24h: false,
    templateName: '',
    templateLanguage: 'en_US',
    followUp: 'none',
    followUpTagId: newLead?.id ?? '',
    followUpAgentId: '',
    followUpNote: '',
    hasAdvancedSteps: false,
  };
}

export default function AutomationsPage() {
  const canEdit = useCan('send-messages');
  const tGate = useTranslations('GatedButton');

  const [automations, setAutomations] = useState<Automation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [members, setMembers] = useState<AccountMember[]>([]);

  // Filter state
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  // Selection + inline editor state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [draft, setDraft] = useState<RuleEditorDraft | null>(null);
  const [loadingRule, setLoadingRule] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);

  // Delete confirmation
  const [pendingDelete, setPendingDelete] = useState<Automation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const replyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const loadList = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error: fetchErr } = await supabase
        .from('automations')
        .select('*')
        .order('created_at', { ascending: false });
      if (fetchErr) throw fetchErr;
      const list = (data ?? []) as Automation[];
      setAutomations(list);
      setError(null);
      return list;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load automation rules.');
      return null;
    }
  }, []);

  const loadResources = useCallback(async () => {
    const supabase = createClient();
    const [tagsRes, templatesRes, memberList] = await Promise.all([
      supabase.from('tags').select('*').order('name'),
      supabase
        .from('message_templates')
        .select('*')
        .eq('status', 'APPROVED')
        .order('name'),
      fetchAccountMembers().catch(() => [] as AccountMember[]),
    ]);
    if (tagsRes.data) setTags(tagsRes.data as Tag[]);
    if (templatesRes.data) setTemplates(templatesRes.data as MessageTemplate[]);
    setMembers(memberList);
  }, []);

  useEffect(() => {
    void loadResources();
    void loadList().then((list) => {
      if (list && list.length > 0) {
        setSelectedId((prev) => prev ?? list[0].id);
      }
    });
  }, [loadList, loadResources]);

  const loadRuleIntoEditor = useCallback(
    async (id: string, currentTags: Tag[]) => {
      setLoadingRule(true);
      try {
        const res = await fetch(`/api/automations/${id}`, { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json?.error || `Failed to load rule (HTTP ${res.status})`);
        }
        const automation = json.automation as Automation;
        const steps = (json.steps ?? []) as LoadedStepNode[];
        setDraft(automationToDraft(automation, steps, currentTags));
        setLastSavedAt(automation.updated_at ?? automation.created_at ?? null);
        setDirty(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to load rule.');
        setDraft(null);
      } finally {
        setLoadingRule(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (isCreatingNew) return;
    if (!selectedId) {
      setDraft(null);
      return;
    }
    void loadRuleIntoEditor(selectedId, tags);
    // Intentionally load when selectedId changes; tags are only fallback for New Lead lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, isCreatingNew]);

  const filteredRules = useMemo(() => {
    const list = automations ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((rule) => {
      if (statusFilter === 'active' && !rule.is_active) return false;
      if (statusFilter === 'off' && rule.is_active) return false;
      if (q) {
        const name = (rule.name ?? '').toLowerCase();
        const desc = (rule.description ?? '').toLowerCase();
        const trig = describeRuleTrigger(rule).toLowerCase();
        if (!name.includes(q) && !desc.includes(q) && !trig.includes(q)) return false;
      }
      return true;
    });
  }, [automations, search, statusFilter]);

  const counts = useMemo(() => {
    const list = automations ?? [];
    const active = list.filter((r) => r.is_active).length;
    return { all: list.length, active, off: list.length - active };
  }, [automations]);

  function updateDraft(patch: Partial<RuleEditorDraft>) {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirty(true);
  }

  function handleSelectRule(id: string) {
    setIsCreatingNew(false);
    setSelectedId(id);
  }

  function handleNewRule() {
    setIsCreatingNew(true);
    setSelectedId(null);
    setDraft(blankDraft(tags));
    setLastSavedAt(null);
    setDirty(true);
  }

  function insertVariable(token: '{name}' | '{phone}') {
    if (!draft) return;
    const el = replyTextareaRef.current;
    const current = draft.replyText;
    if (!el) {
      updateDraft({ replyText: current + token });
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const next = current.slice(0, start) + token + current.slice(end);
    updateDraft({ replyText: next });
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + token.length;
      el.setSelectionRange(caret, caret);
    });
  }

  async function handleToggleActive(rule: Automation, next: boolean) {
    setAutomations((prev) =>
      prev?.map((r) => (r.id === rule.id ? { ...r, is_active: next } : r)) ?? prev,
    );
    if (selectedId === rule.id && !isCreatingNew) {
      setDraft((prev) => (prev ? { ...prev, isActive: next } : prev));
    }

    const res = await fetch(`/api/automations/${rule.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ is_active: next }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setAutomations((prev) =>
        prev?.map((r) => (r.id === rule.id ? { ...r, is_active: !next } : r)) ?? prev,
      );
      if (selectedId === rule.id && !isCreatingNew) {
        setDraft((prev) => (prev ? { ...prev, isActive: !next } : prev));
      }
      toast.error(body?.error ?? 'Could not update rule status.');
      return;
    }
    toast.success(next ? 'Rule activated.' : 'Rule paused.');
  }

  async function handleSave() {
    if (!draft || !canEdit) return;
    const validationError = validateRuleDraft(draft, tags);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setSaving(true);
    try {
      const payload = draftToAutomationPayload(draft, tags);
      if (isCreatingNew) {
        const res = await fetch('/api/automations', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.error ?? `Failed to create rule (HTTP ${res.status})`);
        }
        const created = body.automation as Automation;
        await loadList();
        setIsCreatingNew(false);
        setSelectedId(created.id);
        setLastSavedAt(created.updated_at ?? new Date().toISOString());
        setDirty(false);
        toast.success('Rule created and saved.');
      } else if (selectedId) {
        const res = await fetch(`/api/automations/${selectedId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.error ?? `Failed to save rule (HTTP ${res.status})`);
        }
        await loadList();
        setLastSavedAt(new Date().toISOString());
        setDirty(false);
        toast.success('Changes saved.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save rule.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/automations/${pendingDelete.id}`, {
        method: 'DELETE',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error ?? 'Failed to delete rule.');
      }
      const deletedId = pendingDelete.id;
      setPendingDelete(null);
      const updated = await loadList();
      if (selectedId === deletedId) {
        setSelectedId(updated && updated.length > 0 ? updated[0].id : null);
      }
      toast.success('Rule deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete rule.');
    } finally {
      setDeleting(false);
    }
  }

  const selectedRule = useMemo(
    () => (automations ?? []).find((r) => r.id === selectedId) ?? null,
    [automations, selectedId],
  );

  if (error) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 rounded-xl border border-border bg-white p-6 text-center">
        <AlertCircle className="h-6 w-6 text-red-600" />
        <p className="text-sm text-red-700">{error}</p>
        <Button variant="outline" size="sm" onClick={() => void loadList()}>
          Retry
        </Button>
      </div>
    );
  }

  if (automations === null) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="page-title">Automations</h1>
          <p className="page-desc">Manage automated WhatsApp conversations.</p>
        </div>
        <GatedButton
          canAct={canEdit}
          gateReason={tGate('reasons.createAutomations')}
          onClick={handleNewRule}
          className="bg-emerald-700 text-white hover:bg-emerald-800"
        >
          <Plus className="h-4 w-4" />
          New Rule
        </GatedButton>
      </div>

      {/* Two-Column Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN — RULE LIST */}
        <div className="flex flex-col gap-3 lg:col-span-5">
          <div className="rounded-xl border border-border bg-white p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search rules..."
                aria-label="Search rules"
                className="pl-9"
              />
            </div>

            <div className="mt-3 flex items-center gap-1 rounded-lg bg-muted/40 p-1">
              {(
                [
                  { id: 'all', label: `All (${counts.all})` },
                  { id: 'active', label: `Active (${counts.active})` },
                  { id: 'off', label: `Off (${counts.off})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    'flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                    statusFilter === f.id
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-muted-foreground hover:bg-white hover:text-foreground',
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {automations.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-white px-6 py-12 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <Zap className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-foreground">
                No automation rules yet
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Create your first rule to automatically reply to customers.
              </p>
              <GatedButton
                canAct={canEdit}
                gateReason={tGate('reasons.createAutomations')}
                onClick={handleNewRule}
                className="mt-4 bg-emerald-700 text-white hover:bg-emerald-800"
                size="sm"
              >
                <Plus className="h-3.5 w-3.5" />
                New Rule
              </GatedButton>
            </div>
          ) : filteredRules.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-white px-6 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No matching rules</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Try clearing your search or changing the status filter.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {filteredRules.map((rule) => {
                const isSelected = !isCreatingNew && selectedId === rule.id;
                return (
                  <li key={rule.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectRule(rule.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSelectRule(rule.id);
                        }
                      }}
                      className={cn(
                        'cursor-pointer rounded-xl border p-4 text-left transition-colors',
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/40'
                          : 'border-border bg-white hover:border-emerald-200 hover:bg-emerald-50/15',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {rule.name}
                          </p>
                          {rule.description && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                              {rule.description}
                            </p>
                          )}
                        </div>
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="shrink-0 pt-0.5"
                        >
                          <Switch
                            checked={rule.is_active}
                            disabled={!canEdit}
                            onCheckedChange={(v) =>
                              void handleToggleActive(rule, Boolean(v))
                            }
                            aria-label={`Toggle ${rule.name}`}
                          />
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                          {describeRuleTrigger(rule)}
                        </span>
                        <span className="tabular-nums">
                          {rule.execution_count}{' '}
                          {rule.execution_count === 1 ? 'run' : 'runs'}
                        </span>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* RIGHT COLUMN — INLINE RULE EDITOR */}
        <div className="lg:col-span-7">
          {loadingRule ? (
            <div className="flex h-80 items-center justify-center rounded-xl border bg-white p-6">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
            </div>
          ) : !draft ? (
            <div className="flex h-80 flex-col items-center justify-center rounded-xl border border-dashed bg-white p-6 text-center">
              <Zap className="h-8 w-8 text-muted-foreground/50" />
              <p className="mt-3 text-sm font-medium text-foreground">
                Select a rule to edit
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a rule from the left or click + New Rule to get started.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border bg-white p-6">
              {/* Editor Header */}
              <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
                <Input
                  value={draft.name}
                  onChange={(e) => updateDraft({ name: e.target.value })}
                  placeholder="Rule title"
                  disabled={!canEdit}
                  className="h-9 flex-1 border-transparent bg-transparent px-1 text-base font-semibold shadow-none focus-visible:border-border focus-visible:bg-white"
                />

                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
                    draft.isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 bg-slate-100 text-slate-600',
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      draft.isActive ? 'bg-emerald-600' : 'bg-slate-400',
                    )}
                  />
                  {draft.isActive ? 'Active' : 'Paused'}
                </span>

                {canEdit && (
                  <Switch
                    checked={draft.isActive}
                    onCheckedChange={(v) => updateDraft({ isActive: Boolean(v) })}
                    aria-label="Rule active status"
                  />
                )}

                {!isCreatingNew && selectedRule && canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Delete rule"
                    onClick={() => setPendingDelete(selectedRule)}
                    className="h-8 w-8 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>

              {draft.hasAdvancedSteps && selectedRule && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <span>
                    This rule includes advanced steps. Saving here updates only the
                    simple steps shown below.
                  </span>
                  <Link
                    href={`/automations/${selectedRule.id}/edit`}
                    className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
                  >
                    Open full builder
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              )}

              <div className="mt-5 space-y-6">
                {/* STEP 1 — TRIGGER */}
                <section className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                      1
                    </span>
                    <h2 className="text-sm font-semibold text-foreground">Trigger</h2>
                  </div>
                  <div className="space-y-3 pl-8">
                    <Select
                      value={draft.trigger}
                      disabled={!canEdit}
                      onValueChange={(v) => {
                        if (v) updateDraft({ trigger: v as RuleTriggerOption });
                      }}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RULE_TRIGGER_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {draft.trigger === 'keyword_reply' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="rule-keywords" className="text-xs text-muted-foreground">
                          Keywords (comma-separated)
                        </Label>
                        <Input
                          id="rule-keywords"
                          value={draft.keywords}
                          onChange={(e) => updateDraft({ keywords: e.target.value })}
                          placeholder="e.g. price, quote, demo"
                          disabled={!canEdit}
                        />
                      </div>
                    )}
                  </div>
                </section>

                {/* STEP 2 — REPLY */}
                <section className="space-y-3 border-t border-border pt-5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                      2
                    </span>
                    <h2 className="text-sm font-semibold text-foreground">Reply</h2>
                  </div>
                  <div className="space-y-3 pl-8">
                    <Textarea
                      ref={replyTextareaRef}
                      rows={4}
                      value={draft.replyText}
                      onChange={(e) => updateDraft({ replyText: e.target.value })}
                      placeholder="Write the WhatsApp reply sent to the customer..."
                      disabled={!canEdit}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">Insert:</span>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => insertVariable('{name}')}
                        className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                      >
                        + {'{name}'}
                      </button>
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => insertVariable('{phone}')}
                        className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100 disabled:opacity-50"
                      >
                        + {'{phone}'}
                      </button>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/20 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-medium text-foreground">
                            Use approved Meta template outside 24-hour window
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Required by WhatsApp when the customer has not replied in 24h.
                          </p>
                        </div>
                        <Switch
                          checked={draft.useTemplateOutside24h}
                          disabled={!canEdit}
                          onCheckedChange={(v) =>
                            updateDraft({ useTemplateOutside24h: Boolean(v) })
                          }
                          aria-label="Use approved Meta template outside 24-hour window"
                        />
                      </div>

                      {draft.useTemplateOutside24h && (
                        <div className="mt-3">
                          {templates.length === 0 ? (
                            <p className="text-xs text-muted-foreground">
                              No approved templates found. Sync templates in Settings →
                              Templates.
                            </p>
                          ) : (
                            <Select
                              value={draft.templateName || undefined}
                              disabled={!canEdit}
                              onValueChange={(val) => {
                                const tpl = templates.find((x) => x.name === val);
                                updateDraft({
                                  templateName: val ?? '',
                                  templateLanguage: tpl?.language ?? 'en_US',
                                });
                              }}
                            >
                              <SelectTrigger className="w-full bg-white">
                                <SelectValue placeholder="Select approved template" />
                              </SelectTrigger>
                              <SelectContent>
                                {templates.map((tpl) => (
                                  <SelectItem key={tpl.id} value={tpl.name}>
                                    {tpl.name} ({tpl.language})
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* STEP 3 — FOLLOW-UP (OPTIONAL) */}
                <section className="space-y-3 border-t border-border pt-5">
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800">
                      3
                    </span>
                    <h2 className="text-sm font-semibold text-foreground">
                      Follow-up (Optional)
                    </h2>
                  </div>
                  <div className="space-y-3 pl-8">
                    <Select
                      value={draft.followUp}
                      disabled={!canEdit}
                      onValueChange={(v) => {
                        if (v) updateDraft({ followUp: v as RuleFollowUpOption });
                      }}
                    >
                      <SelectTrigger className="w-full bg-white">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RULE_FOLLOW_UP_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {draft.followUp === 'add_tag_new_lead' && (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Tag</Label>
                        <Select
                          value={draft.followUpTagId || undefined}
                          disabled={!canEdit}
                          onValueChange={(v) => updateDraft({ followUpTagId: v ?? '' })}
                        >
                          <SelectTrigger className="w-full bg-white">
                            <SelectValue placeholder="Choose tag (e.g. New Lead)" />
                          </SelectTrigger>
                          <SelectContent>
                            {tags.map((tag) => (
                              <SelectItem key={tag.id} value={tag.id}>
                                {tag.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {draft.followUp === 'assign_member' && (
                      <div className="space-y-1.5">
                        <Label className="text-xs text-muted-foreground">Team member</Label>
                        <Select
                          value={draft.followUpAgentId || undefined}
                          disabled={!canEdit}
                          onValueChange={(v) => updateDraft({ followUpAgentId: v ?? '' })}
                        >
                          <SelectTrigger className="w-full bg-white">
                            <SelectValue placeholder="Select team member" />
                          </SelectTrigger>
                          <SelectContent>
                            {members.map((m) => (
                              <SelectItem key={m.user_id} value={m.user_id}>
                                {memberLabel(m)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {draft.followUp === 'internal_notification' && (
                      <div className="space-y-2">
                        <Input
                          value={draft.followUpNote}
                          onChange={(e) =>
                            updateDraft({ followUpNote: e.target.value })
                          }
                          placeholder="Internal note, e.g. New lead from {name}"
                          disabled={!canEdit}
                        />
                        {members.length > 0 && (
                          <Select
                            value={draft.followUpAgentId || undefined}
                            disabled={!canEdit}
                            onValueChange={(v) =>
                              updateDraft({ followUpAgentId: v ?? '' })
                            }
                          >
                            <SelectTrigger className="w-full bg-white">
                              <SelectValue placeholder="Notify rule owner (default)" />
                            </SelectTrigger>
                            <SelectContent>
                              {members.map((m) => (
                                <SelectItem key={m.user_id} value={m.user_id}>
                                  {memberLabel(m)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* Footer */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    {lastSavedAt
                      ? `Last saved ${new Date(lastSavedAt).toLocaleString()}`
                      : dirty
                        ? 'Unsaved draft'
                        : 'Not saved yet'}
                  </span>
                  {!isCreatingNew && selectedRule && (
                    <Link
                      href={`/automations/${selectedRule.id}/logs`}
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Logs
                    </Link>
                  )}
                </div>

                <Button
                  onClick={() => void handleSave()}
                  disabled={!canEdit || saving}
                  className="bg-emerald-800 text-white hover:bg-emerald-900"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save Changes
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Delete confirmation */}
      <Dialog
        open={Boolean(pendingDelete)}
        onOpenChange={(v) => !v && !deleting && setPendingDelete(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete rule?</DialogTitle>
            <DialogDescription>
              This will permanently delete &ldquo;{pendingDelete?.name}&rdquo; and its
              execution history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPendingDelete(null)}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => void confirmDelete()}
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
