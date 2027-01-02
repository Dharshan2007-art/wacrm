'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import {
  countAudience,
  type AudienceConfig,
  type AudienceType,
  type CustomFieldFilter,
  type CustomFieldOperator,
} from '@/lib/broadcast-audience';
import {
  parseRecipientFile,
  type RecipientImportSummary,
} from '@/lib/broadcast-recipient-import';
import { CustomField, Tag } from '@/types';
import { Button } from '@/components/ui/button';
import { PhoneCountrySelect } from '@/components/contacts/phone-country-select';
import { toast } from 'sonner';
import {
  Users,
  Tags,
  Filter,
  Upload,
  FileText,
  FileSpreadsheet,
  Loader2,
  ArrowRight,
  ArrowLeft,
  X,
  Globe,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useTranslations } from 'next-intl';

interface Step2Props {
  audience: AudienceConfig;
  onUpdate: (audience: AudienceConfig) => void;
  onNext: () => void;
  onBack: () => void;
}

export function Step2SelectAudience({
  audience,
  onUpdate,
  onNext,
  onBack,
}: Step2Props) {
  const t = useTranslations('Broadcasts.wizard');

  const OPERATOR_OPTIONS = useMemo<{ value: CustomFieldOperator; label: string }[]>(() => [
    { value: 'is', label: t('selectAudience.operatorIs') },
    { value: 'is_not', label: t('selectAudience.operatorIsNot') },
    { value: 'contains', label: t('selectAudience.operatorContains') },
  ], [t]);

  const audienceOptions = useMemo<{
    type: AudienceType;
    label: string;
    description: string;
    icon: typeof Users;
  }[]>(() => [
    {
      type: 'all',
      label: t('selectAudience.method.all'),
      description: t('selectAudience.allDescLoading'),
      icon: Users,
    },
    {
      type: 'tags',
      label: t('selectAudience.method.tags'),
      description: t('selectAudience.tagDesc'),
      icon: Tags,
    },
    {
      type: 'custom_field',
      label: t('selectAudience.method.customField'),
      description: t('selectAudience.customFieldDesc'),
      icon: Filter,
    },
    {
      type: 'csv',
      label: 'Upload File (TXT / CSV / Excel)',
      description: 'Import recipients from a .txt, .csv, or .xlsx/.xls file',
      icon: Upload,
    },
  ], [t]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [loadingFields, setLoadingFields] = useState(false);
  const [estimatedCount, setEstimatedCount] = useState<number | null>(null);
  const [loadingCount, setLoadingCount] = useState(false);
  // The picked file's name, shown back to the user. The parsed rows
  // themselves live on `audience.csvContacts` (owned by the wizard) so
  // they survive stepping forward and back.
  const [pickedCsvName, setPickedCsvName] = useState<string | null>(null);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [defaultCountryCode, setDefaultCountryCode] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<RecipientImportSummary | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const csvInputRef = useRef<HTMLInputElement>(null);
  const txtInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const csvCount = audience.csvContacts?.length ?? 0;
  // Only meaningful while the rows it produced are still in play —
  // picking another audience type wipes `csvContacts`.
  const csvFileName = csvCount > 0 ? pickedCsvName : null;

  // Tags are used both by the primary "Filter by Tags" audience type
  // AND by the exclude-list below — so always load once on mount.
  useEffect(() => {
    async function fetchTags() {
      setLoadingTags(true);
      try {
        const supabase = createClient();
        const { data } = await supabase.from('tags').select('*').order('name');
        setTags(data ?? []);
      } finally {
        setLoadingTags(false);
      }
    }
    fetchTags();
  }, []);

  // Lazy-load custom fields only when that audience type is active.
  useEffect(() => {
    if (audience.type !== 'custom_field') return;
    async function fetchFields() {
      setLoadingFields(true);
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('custom_fields')
          .select('*')
          .order('field_name');
        setCustomFields(data ?? []);
      } finally {
        setLoadingFields(false);
      }
    }
    fetchFields();
  }, [audience.type]);

  const estimateSeq = useRef(0);
  const fetchEstimatedCount = useCallback(async () => {
    const seq = ++estimateSeq.current;
    setLoadingCount(true);
    let count: number | null;
    try {
      count = await countAudience(createClient(), {
        type: audience.type,
        tagIds: audience.tagIds,
        customField: audience.customField,
        csvContacts: audience.csvContacts,
        excludeTagIds: audience.excludeTagIds,
        countryCode: audience.countryCode,
      });
    } catch {
      count = null;
    }
    if (seq !== estimateSeq.current) return;
    setEstimatedCount(count);
    setLoadingCount(false);
  }, [
    audience.type,
    audience.tagIds,
    audience.customField,
    audience.csvContacts,
    audience.excludeTagIds,
    audience.countryCode,
  ]);

  useEffect(() => {
    fetchEstimatedCount();
  }, [fetchEstimatedCount]);

  const processSelectedFile = useCallback(
    async (selected: File, countryOverride?: string | null) => {
      const activeCountry =
        countryOverride !== undefined ? countryOverride : defaultCountryCode;
      setImportBusy(true);
      setImportError(null);
      setPickedFile(selected);
      setPickedCsvName(selected.name);

      try {
        const result = await parseRecipientFile(selected, {
          defaultCountryCode: activeCountry,
        });

        if (!result.ok) {
          if (result.summary) {
            setImportSummary(result.summary);
          } else {
            setImportSummary(null);
          }

          let msg = t('selectAudience.errorCsvParse');
          if (result.error === 'empty_file') {
            msg = 'The selected file is empty.';
          } else if (result.error === 'unsupported_format') {
            msg = 'Unsupported file format. Please upload a .txt, .csv, or .xlsx file.';
          } else if (result.error === 'file_too_large') {
            msg = 'File exceeds the 10 MB size limit.';
          } else if (result.error === 'missing_phone_column') {
            msg = t('selectAudience.errorCsvMissingPhone');
          } else if (result.error === 'excel_parse_failed') {
            msg = result.message ?? 'Could not parse Excel workbook.';
          } else if (
            result.error === 'no_valid_rows' &&
            result.summary &&
            result.summary.missingCountryCodeCount > 0
          ) {
            msg = `Found ${result.summary.missingCountryCodeCount} local number(s) without a + country code. Select a Default Country Code below or prefix numbers with +.`;
          }

          setImportError(msg);
          toast.error(msg);
          onUpdate({ ...audience, csvContacts: undefined });
          return;
        }

        setImportSummary(result.summary);
        if (result.summary.invalidCount > 0) {
          toast.warning(
            t('selectAudience.csvInvalidPhones', {
              count: result.summary.invalidCount,
            }),
          );
        }
        onUpdate({ ...audience, csvContacts: result.summary.contacts });
      } catch {
        const msg = 'Failed to read the selected file.';
        setImportError(msg);
        setImportSummary(null);
        toast.error(msg);
        onUpdate({ ...audience, csvContacts: undefined });
      } finally {
        setImportBusy(false);
      }
    },
    [audience, defaultCountryCode, onUpdate, t],
  );

  async function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0];
    if (!selected) return;
    await processSelectedFile(selected);
    e.target.value = '';
  }

  function handleDefaultCountryChange(next: string | null) {
    setDefaultCountryCode(next);
    if (pickedFile) {
      void processSelectedFile(pickedFile, next);
    }
  }

  function toggleTag(tagId: string) {
    const current = audience.tagIds ?? [];
    const updated = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId];
    onUpdate({ ...audience, tagIds: updated });
  }

  function toggleExcludeTag(tagId: string) {
    const current = audience.excludeTagIds ?? [];
    const updated = current.includes(tagId)
      ? current.filter((id) => id !== tagId)
      : [...current, tagId];
    onUpdate({ ...audience, excludeTagIds: updated });
  }

  function updateCustomField(patch: Partial<CustomFieldFilter>) {
    const prev = audience.customField ?? {
      fieldId: '',
      operator: 'is' as CustomFieldOperator,
      value: '',
    };
    onUpdate({ ...audience, customField: { ...prev, ...patch } });
  }

  const isValid =
    audience.type === 'all' ||
    (audience.type === 'tags' && audience.tagIds && audience.tagIds.length > 0) ||
    (audience.type === 'custom_field' &&
      !!audience.customField?.fieldId &&
      audience.customField.value.length > 0) ||
    (audience.type === 'csv' &&
      audience.csvContacts &&
      audience.csvContacts.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{t('selectAudience.title')}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('selectAudience.subtitle')}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {audienceOptions.map((option: { type: AudienceType; label: string; description: string; icon: typeof Users }) => {
          const isSelected = audience.type === option.type;
          const Icon = option.icon;
          return (
            <button
              key={option.type}
              onClick={() =>
                onUpdate({
                  ...audience,
                  type: option.type,
                  // Wipe shape fields from other types to avoid stale
                  // config leaking across selections.
                  tagIds: option.type === 'tags' ? audience.tagIds : undefined,
                  customField:
                    option.type === 'custom_field'
                      ? audience.customField
                      : undefined,
                  csvContacts:
                    option.type === 'csv' ? audience.csvContacts : undefined,
                })
              }
              className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                isSelected
                  ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                  : 'border-border bg-card/50 hover:border-border'
              }`}
            >
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                  isSelected
                    ? 'bg-primary/10 text-primary'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-medium text-foreground">{option.label}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {option.description}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {audience.type === 'tags' && (
        <div className="rounded-xl border border-border bg-card/50 p-4">
          <p className="mb-3 text-sm font-medium text-foreground">{t('selectAudience.selectTags')}</p>
          {loadingTags ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : tags.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t('selectAudience.noTagsFound')}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => {
                const isSelected = audience.tagIds?.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    onClick={() => toggleTag(tag.id)}
                    className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                      isSelected
                        ? 'border-primary/30 bg-primary/10 text-primary'
                        : 'border-border bg-muted text-muted-foreground hover:border-border'
                    }`}
                  >
                    <span
                      className="mr-1.5 h-2 w-2 rounded-full"
                      style={{ backgroundColor: tag.color }}
                    />
                    {tag.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {audience.type === 'custom_field' && (
        <div className="space-y-3 rounded-xl border border-border bg-card/50 p-4">
          <p className="text-sm font-medium text-foreground">{t('selectAudience.method.customField')}</p>
          {loadingFields ? (
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          ) : customFields.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t('selectAudience.errorLoadFields')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_140px_minmax(0,1fr)]">
              <select
                value={audience.customField?.fieldId ?? ''}
                onChange={(e) => updateCustomField({ fieldId: e.target.value })}
                className="h-9 rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              >
                <option value="">{t('selectAudience.selectField')}</option>
                {customFields.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.field_name}
                  </option>
                ))}
              </select>
              <select
                value={audience.customField?.operator ?? 'is'}
                onChange={(e) =>
                  updateCustomField({
                    operator: e.target.value as CustomFieldOperator,
                  })
                }
                className="h-9 rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary"
              >
                {OPERATOR_OPTIONS.map((op: { value: CustomFieldOperator; label: string }) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={audience.customField?.value ?? ''}
                onChange={(e) => updateCustomField({ value: e.target.value })}
                placeholder={t('selectAudience.valuePlaceholder')}
                className="h-9 rounded-lg border border-border bg-muted px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-primary"
              />
            </div>
          )}
        </div>
      )}

      {audience.type === 'csv' && (
        <div className="space-y-4 rounded-xl border border-border bg-card/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-foreground">
                Upload Recipients (TXT, CSV, or Excel)
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Supports plain TXT (one per line, comma-separated, or &quot;phone, name&quot;), CSV, and Excel (.xlsx).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => txtInputRef.current?.click()}
                disabled={importBusy}
                className="gap-1.5"
              >
                <FileText className="h-3.5 w-3.5" />
                Upload TXT File
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => csvInputRef.current?.click()}
                disabled={importBusy}
                className="gap-1.5"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload CSV File
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => excelInputRef.current?.click()}
                disabled={importBusy}
                className="gap-1.5"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Upload Excel File
              </Button>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) void processSelectedFile(dropped);
            }}
            onClick={() => txtInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                txtInputRef.current?.click();
              }
            }}
            className={`group flex w-full cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center transition-colors ${
              isDragging
                ? 'border-primary bg-primary/10'
                : 'border-border bg-muted/40 hover:border-primary/40 hover:bg-muted/70'
            }`}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground group-hover:text-foreground">
              {importBusy ? (
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              ) : csvFileName || pickedCsvName ? (
                <FileText className="h-5 w-5 text-primary" />
              ) : (
                <Upload className="h-5 w-5" />
              )}
            </div>
            <p className="text-sm font-medium text-foreground">
              {importBusy
                ? 'Processing recipients...'
                : pickedCsvName ?? 'Drag and drop a .txt, .csv, or .xlsx file here, or click to browse'}
            </p>
            {csvCount > 0 && !importBusy && (
              <p className="text-xs text-primary">
                {csvCount.toLocaleString()} valid recipient(s) ready for broadcast
              </p>
            )}
          </div>

          <div className="rounded-lg border border-border/80 bg-muted/30 p-3">
            <p className="text-xs font-medium text-foreground">
              Default Country Code (for local numbers without +)
            </p>
            <p className="mt-0.5 mb-2 text-[11px] text-muted-foreground">
              International numbers starting with + always keep their own country code.
            </p>
            <PhoneCountrySelect
              value={defaultCountryCode}
              onChange={handleDefaultCountryChange}
              className="w-full bg-background sm:w-72"
            />
          </div>

          {importError && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {importSummary && (
            <div className="space-y-3 rounded-lg border border-border bg-background/60 p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Import Summary
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <div className="rounded-md bg-muted/50 px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Total detected</p>
                  <p className="text-sm font-semibold text-foreground">
                    {importSummary.totalEntries.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-md bg-emerald-500/10 px-2.5 py-2">
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">Valid numbers</p>
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    {importSummary.validCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-md bg-amber-500/10 px-2.5 py-2">
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">Invalid</p>
                  <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                    {importSummary.invalidCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-md bg-muted/50 px-2.5 py-2">
                  <p className="text-[11px] text-muted-foreground">Duplicates removed</p>
                  <p className="text-sm font-semibold text-foreground">
                    {importSummary.duplicateCount.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-md bg-primary/10 px-2.5 py-2">
                  <p className="text-[11px] text-primary">Ready to send</p>
                  <p className="text-sm font-semibold text-primary">
                    {importSummary.validCount.toLocaleString()}
                  </p>
                </div>
              </div>

              {importSummary.contacts.length > 0 && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                    Recipient Preview (showing {Math.min(10, importSummary.contacts.length)} of{' '}
                    {importSummary.contacts.length.toLocaleString()})
                  </p>
                  <div className="max-h-48 overflow-y-auto rounded-md border border-border">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted/60 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">#</th>
                          <th className="px-3 py-1.5 font-medium">Phone Number</th>
                          <th className="px-3 py-1.5 font-medium">Name</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {importSummary.contacts.slice(0, 10).map((c, idx) => (
                          <tr key={`${c.phone}-${idx}`}>
                            <td className="px-3 py-1.5 text-muted-foreground">{idx + 1}</td>
                            <td className="px-3 py-1.5 font-mono text-foreground">{c.phone}</td>
                            <td className="px-3 py-1.5 text-muted-foreground">
                              {c.name || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          <input
            ref={txtInputRef}
            type="file"
            accept=".txt,text/plain,.csv,text/csv,.xlsx,.xls"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            onChange={handleFileInputChange}
            className="hidden"
          />
        </div>
      )}

      <div className="rounded-xl border border-border bg-card/50 p-4">
        <div className="mb-1 flex items-center gap-2">
          <Globe className="h-4 w-4 text-primary" />
          <p className="text-sm font-medium text-foreground">
            {t('selectAudience.countryTitle')}
          </p>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          {t('selectAudience.countryDesc')}
        </p>
        <PhoneCountrySelect
          value={audience.countryCode ?? null}
          onChange={(next) =>
            onUpdate({ ...audience, countryCode: next ?? undefined })
          }
          className="w-full bg-muted sm:w-72"
        />
      </div>

      {/* Exclude list — applies regardless of audience type */}
      <div className="rounded-xl border border-border bg-card/50 p-4">
        <div className="mb-3 flex items-center gap-2">
          <X className="h-4 w-4 text-red-400" />
          <p className="text-sm font-medium text-foreground">
            {t('selectAudience.excludeTags')}
          </p>
        </div>
        {tags.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t('selectAudience.noTagsFound')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => {
              const isExcluded = audience.excludeTagIds?.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  onClick={() => toggleExcludeTag(tag.id)}
                  className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium transition-all ${
                    isExcluded
                      ? 'border-red-500/30 bg-red-500/10 text-red-300'
                      : 'border-border bg-muted text-muted-foreground hover:border-border'
                  }`}
                >
                  <span
                    className="mr-1.5 h-2 w-2 rounded-full"
                    style={{ backgroundColor: tag.color }}
                  />
                  {tag.name}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Audience Summary */}
      <div className="rounded-xl border border-border bg-card/50 p-4">
        <p className="mb-2 text-sm font-medium text-foreground">{t('selectAudience.audienceSummary')}</p>
        {loadingCount ? (
          <div className="flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="text-xs text-muted-foreground">{t('selectAudience.calculating')}</span>
          </div>
        ) : estimatedCount !== null ? (
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-primary" />
            <span className="text-sm text-foreground">
              {estimatedCount.toLocaleString()}
            </span>
            <span className="text-xs text-muted-foreground">{t('selectAudience.estimatedRecipients')}</span>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {t('selectAudience.selectTypeForEstimate')}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-border pt-4">
        <Button
          variant="outline"
          onClick={onBack}
          className="border-border text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('back')}
        </Button>
        <Button
          onClick={onNext}
          disabled={!isValid}
          className="bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {t('next')}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
