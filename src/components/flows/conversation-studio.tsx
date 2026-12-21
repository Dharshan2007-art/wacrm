'use client';

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Copy,
  List,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Smartphone,
  Tag as TagIcon,
  Trash2,
  UserCheck,
  CheckCheck,
  Image as ImageIcon,
  Play,
  CornerDownRight,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import {
  NODE_META,
  NodeIconChip,
  groupNodeTypesByCategory,
  slugify,
  summarizeNode,
  type BuilderNode,
  type NodeType,
} from './shared';
import { NodeConfigForm } from './forms/node-config-form';
import { IssueLine } from './validation-panel';
import { useFlowEditor, type BuilderState } from './flow-editor-state';

const NODE_TYPES: NodeType[] = [
  'start',
  'send_buttons',
  'send_list',
  'send_message',
  'send_media',
  'collect_input',
  'condition',
  'set_tag',
  'handoff',
  'end',
];

type StudioTab = 'steps' | 'configure' | 'preview';

export function ConversationStudio() {
  const t = useTranslations('Flows.builder');
  const tSummary = useTranslations('Flows.summary');
  const {
    state,
    setState,
    issues,
    flashKey,
    addNode,
    updateNode,
    updateNodeConfig,
    reorderNode,
    duplicateNode,
    removeNode,
  } = useFlowEditor();

  const [selectedKey, setSelectedKey] = useState<string | null>(() => {
    if (state.entry_node_id && state.nodes.some((n) => n.node_key === state.entry_node_id)) {
      return state.entry_node_id;
    }
    return state.nodes[0]?.node_key ?? null;
  });

  // Mobile/tablet panel tab
  const [mobileTab, setMobileTab] = useState<StudioTab>('steps');

  // Derive a valid selected key so removed nodes never leave a stale selection
  const effectiveSelectedKey = useMemo(() => {
    if (selectedKey && state.nodes.some((n) => n.node_key === selectedKey)) {
      return selectedKey;
    }
    if (state.entry_node_id && state.nodes.some((n) => n.node_key === state.entry_node_id)) {
      return state.entry_node_id;
    }
    return state.nodes[0]?.node_key ?? null;
  }, [selectedKey, state.nodes, state.entry_node_id]);

  // Jump to node when validation bar issue is clicked
  useEffect(() => {
    if (!flashKey) return;
    if (!state.nodes.some((n) => n.node_key === flashKey)) return;
    const frame = requestAnimationFrame(() => {
      setSelectedKey(flashKey);
      setMobileTab('configure');
    });
    return () => cancelAnimationFrame(frame);
  }, [flashKey, state.nodes]);

  const selectedNode = useMemo(
    () => state.nodes.find((n) => n.node_key === effectiveSelectedKey) ?? null,
    [state.nodes, effectiveSelectedKey],
  );

  const triggerIssues = useMemo(
    () => issues.filter((i) => i.scope === 'trigger'),
    [issues],
  );

  const selectedIssues = useMemo(
    () =>
      selectedNode
        ? issues.filter((i) => i.scope === 'node' && i.node_key === selectedNode.node_key)
        : [],
    [issues, selectedNode],
  );

  const errorKeys = useMemo(() => {
    const set = new Set<string>();
    for (const issue of issues) {
      if (issue.scope === 'node' && issue.severity === 'error' && issue.node_key) {
        set.add(issue.node_key);
      }
    }
    return set;
  }, [issues]);

  const handleAdd = (type: NodeType) => {
    const key = addNode(type);
    setSelectedKey(key);
    setMobileTab('configure');
  };

  const handleDuplicate = (key: string) => {
    const copyKey = duplicateNode(key);
    if (copyKey) {
      setSelectedKey(copyKey);
      setMobileTab('configure');
    }
  };

  const handleRemove = (key: string) => {
    removeNode(key);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Mobile / Tablet panel tabs */}
      <div className="flex items-center gap-1 border-b border-border bg-muted/30 p-2 lg:hidden">
        {(
          [
            { id: 'steps', label: `Steps (${state.nodes.length})`, icon: List },
            { id: 'configure', label: 'Configure', icon: SlidersHorizontal },
            { id: 'preview', label: 'Preview', icon: Smartphone },
          ] as { id: StudioTab; label: string; icon: typeof List }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMobileTab(tab.id)}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                active
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-muted-foreground hover:bg-white hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Three-Panel Grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        {/* PANEL 1 — LEFT: STEPS */}
        <aside
          className={cn(
            'flex min-h-0 flex-col bg-slate-50/50 lg:col-span-3',
            mobileTab !== 'steps' && 'hidden lg:flex',
          )}
        >
          {/* Trigger mini-card */}
          <div className="space-y-2.5 border-b border-border bg-white p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Trigger
              </span>
            </div>
            <Select
              value={state.trigger_type}
              onValueChange={(v) =>
                setState((s) => ({
                  ...s,
                  trigger_type: v as BuilderState['trigger_type'],
                  trigger_config: v === 'keyword' ? { keywords: [] } : {},
                }))
              }
            >
              <SelectTrigger className="h-8 w-full bg-white text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="first_inbound_message">
                  First message from contact
                </SelectItem>
                <SelectItem value="keyword">Customer sends keyword</SelectItem>
                <SelectItem value="manual">Manual launch</SelectItem>
              </SelectContent>
            </Select>
            {state.trigger_type === 'keyword' && (
              <KeywordsDraftInput
                keywords={
                  Array.isArray(state.trigger_config.keywords)
                    ? (state.trigger_config.keywords as string[])
                    : []
                }
                onChange={(keywords) =>
                  setState((s) => ({
                    ...s,
                    trigger_config: { ...s.trigger_config, keywords },
                  }))
                }
              />
            )}
            {triggerIssues.map((issue, idx) => (
              <IssueLine key={idx} issue={issue} />
            ))}
          </div>

          {/* Steps header + Add button */}
          <div className="flex items-center justify-between px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">
              Steps ({state.nodes.length})
            </span>
            <AddStepMenu onAdd={handleAdd} t={t} />
          </div>

          {/* Step list */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
            {state.nodes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-white p-5 text-center">
                <MessageSquare className="mx-auto h-6 w-6 text-muted-foreground/50" />
                <p className="mt-2 text-xs font-medium text-foreground">No steps yet</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Click &ldquo;+ Add&rdquo; to create your first step.
                </p>
              </div>
            ) : (
              <ul className="space-y-2">
                {state.nodes.map((node, index) => {
                  const isSelected = node.node_key === effectiveSelectedKey;
                  const isEntry = state.entry_node_id === node.node_key;
                  const hasError = errorKeys.has(node.node_key);
                  const isFlashed = flashKey === node.node_key;
                  const summary = summarizeNode(node, tSummary);

                  return (
                    <li key={node.node_key}>
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setSelectedKey(node.node_key);
                          setMobileTab('configure');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedKey(node.node_key);
                            setMobileTab('configure');
                          }
                        }}
                        className={cn(
                          'group cursor-pointer rounded-xl border bg-white p-2.5 transition-all',
                          isSelected
                            ? 'border-emerald-500 bg-emerald-50/50 shadow-xs'
                            : hasError
                              ? 'border-red-300 hover:border-red-400'
                              : 'border-border hover:border-emerald-200',
                          isFlashed && 'ring-2 ring-emerald-500 ring-offset-1',
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold tabular-nums text-slate-600">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-semibold text-foreground">
                                {t(`nodes.${node.node_type}.label`)}
                              </span>
                              {isEntry && (
                                <Badge
                                  variant="outline"
                                  className="border-emerald-300 bg-emerald-50 px-1 py-0 text-[9px] font-semibold text-emerald-700"
                                >
                                  Start
                                </Badge>
                              )}
                              {hasError && (
                                <CircleAlert className="h-3.5 w-3.5 shrink-0 text-red-500" />
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {summary || node.node_key}
                            </p>
                          </div>
                        </div>

                        {/* Quick controls */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-2 flex items-center justify-end gap-0.5 border-t border-border/60 pt-1.5 opacity-80 transition-opacity group-hover:opacity-100"
                        >
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => reorderNode(node.node_key, 'up')}
                            title="Move up"
                            aria-label="Move step up"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === state.nodes.length - 1}
                            onClick={() => reorderNode(node.node_key, 'down')}
                            title="Move down"
                            aria-label="Move step down"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(node.node_key)}
                            title="Duplicate step"
                            aria-label="Duplicate step"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(node.node_key)}
                            title="Remove step"
                            aria-label="Remove step"
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* PANEL 2 — CENTER: CONFIGURE */}
        <section
          className={cn(
            'flex min-h-0 flex-col bg-white lg:col-span-5',
            mobileTab !== 'configure' && 'hidden lg:flex',
          )}
        >
          {!selectedNode ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <SlidersHorizontal className="h-8 w-8 text-muted-foreground/40" />
              <p className="mt-3 text-sm font-medium text-foreground">
                Select a step to configure
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Choose a step from the left panel or add a new one.
              </p>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              {/* Step header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <NodeIconChip type={selectedNode.node_type} size={32} iconSize={16} />
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-semibold text-foreground">
                      {t(`nodes.${selectedNode.node_type}.label`)}
                    </h2>
                    <code className="text-[11px] text-muted-foreground">
                      {selectedNode.node_key}
                    </code>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {state.entry_node_id !== selectedNode.node_key ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() =>
                        setState((s) => ({
                          ...s,
                          entry_node_id: selectedNode.node_key,
                        }))
                      }
                    >
                      <CornerDownRight className="h-3 w-3" />
                      Set as Start
                    </Button>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-emerald-300 bg-emerald-50 text-emerald-700"
                    >
                      Starting step
                    </Badge>
                  )}
                </div>
              </div>

              {/* Config body */}
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
                <NodeConfigForm
                  node={selectedNode}
                  allNodes={state.nodes}
                  showAdvanced={false}
                  onUpdateConfig={(patch) =>
                    updateNodeConfig(selectedNode.node_key, patch)
                  }
                />

                {selectedIssues.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-red-200 bg-red-50/60 p-3">
                    <p className="text-xs font-semibold text-red-700">
                      Validation issues
                    </p>
                    {selectedIssues.map((issue, i) => (
                      <IssueLine key={i} issue={issue} />
                    ))}
                  </div>
                )}

                <div className="border-t border-border pt-4">
                  <Label className="mb-1.5 block text-xs text-muted-foreground">
                    Step key (advanced identifier)
                  </Label>
                  <Input
                    value={selectedNode.node_key}
                    onChange={(e) => {
                      const nextKey = slugify(e.target.value, selectedNode.node_key);
                      updateNode(selectedNode.node_key, { node_key: nextKey });
                      setSelectedKey(nextKey);
                    }}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          )}
        </section>

        {/* PANEL 3 — RIGHT: LIVE WHATSAPP PREVIEW */}
        <aside
          className={cn(
            'flex min-h-0 flex-col bg-slate-50/70 lg:col-span-4',
            mobileTab !== 'preview' && 'hidden lg:flex',
          )}
        >
          <WhatsAppPreviewPanel
            flowName={state.name}
            nodes={state.nodes}
            entryNodeKey={state.entry_node_id}
            selectedNodeKey={effectiveSelectedKey}
            onSelectNode={(key) => setSelectedKey(key)}
          />
        </aside>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// Add Step Menu (Base UI safe with DropdownMenuGroup)
// ------------------------------------------------------------
function AddStepMenu({
  onAdd,
  t,
}: {
  onAdd: (type: NodeType) => void;
  t: ReturnType<typeof useTranslations>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-700 bg-emerald-700 px-2.5 text-xs font-medium text-white transition-colors hover:bg-emerald-800">
        <Plus className="h-3.5 w-3.5" />
        Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="border-border bg-popover">
        {groupNodeTypesByCategory(NODE_TYPES).map((group, i) => (
          <Fragment key={group.id}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t(`categories.${group.id}`)}
              </DropdownMenuLabel>
              {group.types.map((type) => {
                const meta = NODE_META[type];
                return (
                  <DropdownMenuItem key={type} onClick={() => onAdd(type)}>
                    <meta.icon className={cn('h-3.5 w-3.5', meta.color)} />
                    {t(`nodes.${type}.label`)}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ------------------------------------------------------------
// Comma-separated keywords input (preserves trailing comma)
// ------------------------------------------------------------
function KeywordsDraftInput({
  keywords,
  onChange,
}: {
  keywords: string[];
  onChange: (keywords: string[]) => void;
}) {
  const [draft, setDraft] = useState(keywords.join(', '));
  const commit = () => {
    const parsed = draft
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    setDraft(parsed.join(', '));
    onChange(parsed);
  };
  return (
    <Input
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
      placeholder="e.g. menu, help, hi"
      className="h-8 bg-white text-xs"
    />
  );
}

// ------------------------------------------------------------
// Live Interactive WhatsApp Preview Panel
// ------------------------------------------------------------
interface PreviewMessage {
  id: string;
  sender: 'bot' | 'customer' | 'system';
  text: string;
  mediaType?: string;
  mediaUrl?: string;
  buttons?: { title: string; next_node_key?: string }[];
  listButton?: string;
  listRows?: { title: string; description?: string; next_node_key?: string }[];
  nodeKey?: string;
}

function WhatsAppPreviewPanel({
  flowName,
  nodes,
  entryNodeKey,
  selectedNodeKey,
  onSelectNode,
}: {
  flowName: string;
  nodes: BuilderNode[];
  entryNodeKey: string | null;
  selectedNodeKey: string | null;
  onSelectNode: (key: string) => void;
}) {
  const [mode, setMode] = useState<'selected' | 'simulate'>('selected');
  const [transcript, setTranscript] = useState<PreviewMessage[]>([]);
  const [currentSimKey, setCurrentSimKey] = useState<string | null>(null);
  const [simInput, setSimInput] = useState('');
  const simSeqRef = useRef(0);

  const byKey = useMemo(
    () => new Map(nodes.map((n) => [n.node_key, n])),
    [nodes],
  );

  function buildMessageFromNode(node: BuilderNode, suffix = ''): PreviewMessage {
    const c = node.config ?? {};
    const id = `${node.node_key}-${suffix}`;
    switch (node.node_type) {
      case 'start':
        return { id, sender: 'system', text: 'Flow started', nodeKey: node.node_key };
      case 'send_message':
        return {
          id,
          sender: 'bot',
          text: String(c.text ?? '').trim() || '(Empty message)',
          nodeKey: node.node_key,
        };
      case 'send_buttons': {
        const btns = Array.isArray(c.buttons)
          ? (c.buttons as { title?: string; next_node_key?: string }[]).map((b) => ({
              title: b.title || 'Button',
              next_node_key: b.next_node_key,
            }))
          : [];
        return {
          id,
          sender: 'bot',
          text: String(c.text ?? '').trim() || '(Empty prompt)',
          buttons: btns,
          nodeKey: node.node_key,
        };
      }
      case 'send_list': {
        const rows: { title: string; description?: string; next_node_key?: string }[] = [];
        const sections = Array.isArray(c.sections) ? (c.sections as { rows?: unknown[] }[]) : [];
        for (const sec of sections) {
          if (!Array.isArray(sec.rows)) continue;
          for (const r of sec.rows as { title?: string; description?: string; next_node_key?: string }[]) {
            rows.push({
              title: r.title || 'Option',
              description: r.description,
              next_node_key: r.next_node_key,
            });
          }
        }
        return {
          id,
          sender: 'bot',
          text: String(c.text ?? '').trim() || '(Empty prompt)',
          listButton: String(c.button_label ?? 'Choose option'),
          listRows: rows,
          nodeKey: node.node_key,
        };
      }
      case 'send_media':
        return {
          id,
          sender: 'bot',
          text: String(c.caption ?? '').trim() || String(c.filename ?? '').trim(),
          mediaType: String(c.media_type ?? 'image'),
          mediaUrl: String(c.media_url ?? ''),
          nodeKey: node.node_key,
        };
      case 'collect_input':
        return {
          id,
          sender: 'bot',
          text: String(c.prompt_text ?? '').trim() || '(Waiting for customer reply)',
          nodeKey: node.node_key,
        };
      case 'condition':
        return {
          id,
          sender: 'system',
          text: `Condition: ${String(c.subject ?? 'var')} ${String(c.operator ?? 'equals')} "${String(c.value ?? '')}"`,
          nodeKey: node.node_key,
        };
      case 'set_tag':
        return {
          id,
          sender: 'system',
          text: `Tag action (${String(c.mode ?? 'add')})`,
          nodeKey: node.node_key,
        };
      case 'handoff':
        return {
          id,
          sender: 'system',
          text: `Transferred to human agent${c.note ? `: ${String(c.note)}` : ''}`,
          nodeKey: node.node_key,
        };
      case 'end':
        return { id, sender: 'system', text: 'Conversation flow ended', nodeKey: node.node_key };
    }
  }

  function startSimulation() {
    setMode('simulate');
    const startKey =
      (entryNodeKey && byKey.has(entryNodeKey) ? entryNodeKey : null) ??
      nodes[0]?.node_key ??
      null;
    if (!startKey) {
      setTranscript([]);
      setCurrentSimKey(null);
      return;
    }
    const items: PreviewMessage[] = [];
    let cursor: string | null = startKey;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const node = byKey.get(cursor);
      if (!node) break;
      items.push(buildMessageFromNode(node, String(items.length)));
      if (
        node.node_type === 'send_buttons' ||
        node.node_type === 'send_list' ||
        node.node_type === 'collect_input' ||
        node.node_type === 'end' ||
        node.node_type === 'handoff'
      ) {
        setCurrentSimKey(node.node_key);
        setTranscript(items);
        return;
      }
      const next =
        node.node_type === 'condition'
          ? String(node.config?.true_next ?? '')
          : String(node.config?.next_node_key ?? '');
      cursor = next && byKey.has(next) ? next : null;
    }
    setTranscript(items);
    setCurrentSimKey(null);
  }

  function advanceFromChoice(label: string, nextKey?: string) {
    simSeqRef.current += 1;
    const items: PreviewMessage[] = [
      ...transcript,
      { id: `cust-${simSeqRef.current}`, sender: 'customer', text: label },
    ];
    let cursor = nextKey && byKey.has(nextKey) ? nextKey : null;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      visited.add(cursor);
      const node = byKey.get(cursor);
      if (!node) break;
      items.push(buildMessageFromNode(node, String(items.length)));
      if (
        node.node_type === 'send_buttons' ||
        node.node_type === 'send_list' ||
        node.node_type === 'collect_input' ||
        node.node_type === 'end' ||
        node.node_type === 'handoff'
      ) {
        setCurrentSimKey(node.node_key);
        setTranscript(items);
        onSelectNode(node.node_key);
        return;
      }
      const nxt =
        node.node_type === 'condition'
          ? String(node.config?.true_next ?? '')
          : String(node.config?.next_node_key ?? '');
      cursor = nxt && byKey.has(nxt) ? nxt : null;
    }
    setTranscript(items);
    setCurrentSimKey(null);
  }

  const selectedNode = selectedNodeKey ? byKey.get(selectedNodeKey) ?? null : null;
  const activeMessages =
    mode === 'selected'
      ? selectedNode
        ? [buildMessageFromNode(selectedNode, 'sel')]
        : []
      : transcript;

  const activeSimNode = currentSimKey ? byKey.get(currentSimKey) ?? null : null;

  return (
    <div className="flex h-full min-h-0 flex-col p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">Live Preview</span>
        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-white p-0.5">
          <button
            type="button"
            onClick={() => setMode('selected')}
            className={cn(
              'rounded px-2 py-1 text-[11px] font-medium transition-colors',
              mode === 'selected'
                ? 'bg-emerald-700 text-white'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Step
          </button>
          <button
            type="button"
            onClick={startSimulation}
            className={cn(
              'inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors',
              mode === 'simulate'
                ? 'bg-emerald-700 text-white'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Play className="h-3 w-3" />
            Run
          </button>
        </div>
      </div>

      {/* WhatsApp phone frame */}
      <div className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-[#efeae2] shadow-sm">
        {/* WA Header */}
        <div className="flex items-center justify-between bg-[#075e54] px-3.5 py-2.5 text-white">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">
              {flowName || 'WhatsApp Preview'}
            </p>
            <p className="text-[10px] text-emerald-100/90">Automated conversation</p>
          </div>
          {mode === 'simulate' && (
            <button
              type="button"
              onClick={startSimulation}
              title="Restart preview"
              aria-label="Restart preview"
              className="rounded-md p-1 text-emerald-100 hover:bg-white/15 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Chat stream */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          {activeMessages.length === 0 ? (
            <div className="mx-auto mt-10 max-w-[210px] rounded-lg bg-white/80 px-3 py-2 text-center text-[11px] text-slate-600 shadow-xs">
              Select a step or click Run to preview this WhatsApp conversation.
            </div>
          ) : (
            activeMessages.map((msg) => {
              if (msg.sender === 'system') {
                return (
                  <div key={msg.id} className="flex justify-center">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-[10px] font-medium text-amber-900 shadow-xs">
                      {msg.text.startsWith('Tag') && <TagIcon className="h-2.5 w-2.5" />}
                      {msg.text.startsWith('Transferred') && (
                        <UserCheck className="h-2.5 w-2.5" />
                      )}
                      {msg.text}
                    </span>
                  </div>
                );
              }

              if (msg.sender === 'customer') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] rounded-xl rounded-tr-xs bg-[#d9fdd3] px-3 py-2 text-xs text-slate-800 shadow-xs">
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                      <div className="mt-1 flex items-center justify-end gap-1 text-[9px] text-slate-500">
                        <span>Now</span>
                        <CheckCheck className="h-3 w-3 text-sky-600" />
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex flex-col items-start gap-1">
                  <div className="w-full max-w-[88%] rounded-xl rounded-tl-xs bg-white px-3 py-2 text-xs text-slate-800 shadow-xs">
                    {msg.mediaType && (
                      <div className="mb-2 flex h-24 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-500">
                        {msg.mediaUrl && msg.mediaType === 'image' ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={msg.mediaUrl}
                            alt="Preview media"
                            className="h-full w-full rounded-lg object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1 text-[10px]">
                            <ImageIcon className="h-5 w-5" />
                            <span className="uppercase">{msg.mediaType}</span>
                          </div>
                        )}
                      </div>
                    )}
                    {msg.text && (
                      <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                    )}
                    <div className="mt-1 text-right text-[9px] text-slate-400">Now</div>
                  </div>

                  {/* Buttons */}
                  {msg.buttons && msg.buttons.length > 0 && (
                    <div className="flex w-full max-w-[88%] flex-col gap-1">
                      {msg.buttons.map((btn, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={() => {
                            if (mode === 'simulate') {
                              advanceFromChoice(btn.title, btn.next_node_key);
                            } else if (btn.next_node_key && byKey.has(btn.next_node_key)) {
                              onSelectNode(btn.next_node_key);
                            }
                          }}
                          className="w-full rounded-lg border border-emerald-200/70 bg-white px-3 py-1.5 text-center text-xs font-medium text-[#00a884] shadow-xs transition-colors hover:bg-emerald-50"
                        >
                          {btn.title}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* List choices */}
                  {msg.listRows && msg.listRows.length > 0 && (
                    <div className="w-full max-w-[88%] overflow-hidden rounded-lg border border-emerald-200/70 bg-white shadow-xs">
                      <div className="border-b border-slate-100 px-3 py-1.5 text-center text-[11px] font-semibold text-[#00a884]">
                        {msg.listButton || 'Options'}
                      </div>
                      <div className="divide-y divide-slate-100">
                        {msg.listRows.map((row, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              if (mode === 'simulate') {
                                advanceFromChoice(row.title, row.next_node_key);
                              } else if (
                                row.next_node_key &&
                                byKey.has(row.next_node_key)
                              ) {
                                onSelectNode(row.next_node_key);
                              }
                            }}
                            className="block w-full px-3 py-1.5 text-left transition-colors hover:bg-emerald-50"
                          >
                            <p className="text-xs font-medium text-slate-800">
                              {row.title}
                            </p>
                            {row.description && (
                              <p className="truncate text-[10px] text-slate-500">
                                {row.description}
                              </p>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Preview Input (active during collect_input simulation) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!simInput.trim() || !activeSimNode) return;
            const nextKey = String(activeSimNode.config?.next_node_key ?? '');
            advanceFromChoice(simInput.trim(), nextKey);
            setSimInput('');
          }}
          className="flex items-center gap-2 border-t border-black/5 bg-[#f0f2f5] p-2"
        >
          <input
            value={simInput}
            onChange={(e) => setSimInput(e.target.value)}
            disabled={mode !== 'simulate' || activeSimNode?.node_type !== 'collect_input'}
            placeholder={
              mode === 'simulate' && activeSimNode?.node_type === 'collect_input'
                ? 'Type simulated reply...'
                : 'Preview mode'
            }
            className="h-8 flex-1 rounded-full bg-white px-3 text-xs outline-none placeholder:text-slate-400 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={
              mode !== 'simulate' ||
              activeSimNode?.node_type !== 'collect_input' ||
              !simInput.trim()
            }
            aria-label="Send simulated reply"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#00a884] text-white disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
