"use client";

import { useMemo, useState } from "react";
import { CheckSquare, Search, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ALL_EXACT_FEATURE_KEYS,
  EXACT_FEATURE_CATEGORIES,
} from "@/lib/saas/feature-permissions";
import type { PermissionKey } from "@/lib/saas/permissions";
import { cn } from "@/lib/utils";

interface FeaturePermissionsMatrixProps {
  selected: PermissionKey[];
  onChange: (next: PermissionKey[]) => void;
  disabled?: boolean;
}

export function FeaturePermissionsMatrix({
  selected,
  onChange,
  disabled = false,
}: FeaturePermissionsMatrixProps) {
  const [search, setSearch] = useState("");
  const selectedSet = useMemo(() => new Set<string>(selected), [selected]);

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return EXACT_FEATURE_CATEGORIES;
    return EXACT_FEATURE_CATEGORIES.map((cat) => {
      const catMatch = cat.label.toLowerCase().includes(q);
      const matchedActions = catMatch
        ? cat.actions
        : cat.actions.filter((a) => a.label.toLowerCase().includes(q));
      return { ...cat, actions: matchedActions };
    }).filter((cat) => cat.actions.length > 0);
  }, [search]);

  const allSelected =
    ALL_EXACT_FEATURE_KEYS.length > 0 &&
    ALL_EXACT_FEATURE_KEYS.every((k) => selectedSet.has(k));

  const togglePermission = (key: PermissionKey) => {
    if (disabled) return;
    if (selectedSet.has(key)) {
      onChange(selected.filter((k) => k !== key));
    } else {
      onChange([...selected, key]);
    }
  };

  const toggleCategory = (keys: PermissionKey[]) => {
    if (disabled) return;
    const everySelected = keys.every((k) => selectedSet.has(k));
    if (everySelected) {
      const remove = new Set<string>(keys);
      onChange(selected.filter((k) => !remove.has(k)));
    } else {
      const merged = new Set<PermissionKey>(selected);
      for (const k of keys) merged.add(k);
      onChange(Array.from(merged));
    }
  };

  const selectAllGlobal = () => {
    if (disabled) return;
    onChange([...ALL_EXACT_FEATURE_KEYS]);
  };

  const deselectAllGlobal = () => {
    if (disabled) return;
    onChange([]);
  };

  return (
    <div className="space-y-3 rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Feature Permissions
          </h3>
          <p className="text-xs text-muted-foreground">
            Selected permissions: <span className="font-semibold text-foreground">{selected.length}</span> / {ALL_EXACT_FEATURE_KEYS.length}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search permissions..."
              className="h-8 w-52 pl-8 text-xs"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || allSelected}
            onClick={selectAllGlobal}
            className="h-8 rounded-md text-xs"
          >
            <CheckSquare className="mr-1.5 h-3.5 w-3.5" />
            Select All
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || selected.length === 0}
            onClick={deselectAllGlobal}
            className="h-8 rounded-md text-xs"
          >
            <Square className="mr-1.5 h-3.5 w-3.5" />
            Deselect All
          </Button>
        </div>
      </div>

      {filteredCategories.length === 0 ? (
        <div className="py-6 text-center text-xs text-muted-foreground">
          No feature permissions match &ldquo;{search}&rdquo;. Previously selected permissions remain preserved.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredCategories.map((cat) => {
            const catKeys = cat.actions.map((a) => a.key);
            const selectedCount = catKeys.filter((k) => selectedSet.has(k)).length;
            const catAll = selectedCount === catKeys.length && catKeys.length > 0;
            const catIndeterminate = selectedCount > 0 && selectedCount < catKeys.length;

            return (
              <div
                key={cat.id}
                className="rounded-md border border-border bg-muted/20 p-3"
              >
                <div className="mb-2 flex items-center justify-between border-b border-border pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                    <input
                      type="checkbox"
                      checked={catAll}
                      ref={(el) => {
                        if (el) el.indeterminate = catIndeterminate;
                      }}
                      disabled={disabled}
                      onChange={() => toggleCategory(catKeys)}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    <span>{cat.label}</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground">
                    {selectedCount}/{catKeys.length} (Select All)
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {cat.actions.map((action) => {
                    const checked = selectedSet.has(action.key);
                    return (
                      <label
                        key={action.key}
                        className={cn(
                          "flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-xs transition-colors",
                          checked
                            ? "border-primary/40 bg-primary/10 font-medium text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground",
                          disabled && "cursor-not-allowed opacity-60",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => togglePermission(action.key)}
                          className="h-3.5 w-3.5 rounded border-border accent-primary"
                        />
                        <span>{action.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
