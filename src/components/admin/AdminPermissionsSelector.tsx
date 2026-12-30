'use client';

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, Check, Minus, ShieldCheck } from 'lucide-react';
import {
  ADMIN_NAV_PERMISSIONS,
  ALL_ASSIGNABLE_ADMIN_URLS,
} from '@/lib/admin-permissions';

interface AdminPermissionsSelectorProps {
  selectedPermissions: string[];
  onChange: (next: string[]) => void;
}

export function AdminPermissionsSelector({
  selectedPermissions,
  onChange,
}: AdminPermissionsSelectorProps) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    for (const group of ADMIN_NAV_PERMISSIONS) {
      initial[group.title] = true;
    }
    return initial;
  });

  const selectedSet = new Set(selectedPermissions);

  const toggleGroupExpand = (title: string) => {
    setExpandedGroups((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  const toggleGroupSelection = (urls: string[]) => {
    const allSelected = urls.every((u) => selectedSet.has(u));
    const next = new Set(selectedPermissions);
    if (allSelected) {
      urls.forEach((u) => next.delete(u));
    } else {
      urls.forEach((u) => next.add(u));
    }
    onChange(Array.from(next));
  };

  const toggleItemSelection = (url: string) => {
    const next = new Set(selectedPermissions);
    if (next.has(url)) {
      next.delete(url);
    } else {
      next.add(url);
    }
    onChange(Array.from(next));
  };

  const handleSelectAll = () => {
    onChange([...ALL_ASSIGNABLE_ADMIN_URLS]);
  };

  const handleClearAll = () => {
    onChange([]);
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-border">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" />
          <span className="text-[11px] font-bold text-foreground uppercase tracking-wide">
            Menu &amp; Sub-Menu Access
          </span>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
            {selectedPermissions.length} / {ALL_ASSIGNABLE_ADMIN_URLS.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSelectAll}
            className="rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold text-foreground hover:bg-muted transition-colors"
          >
            Select All
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className="rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="max-h-60 overflow-y-auto pr-1 space-y-1.5">
        {ADMIN_NAV_PERMISSIONS.map((group) => {
          const groupUrls = group.items.map((i) => i.url);
          const selectedCount = groupUrls.filter((u) => selectedSet.has(u)).length;
          const allSelected = selectedCount === groupUrls.length && groupUrls.length > 0;
          const someSelected = selectedCount > 0 && selectedCount < groupUrls.length;
          const isExpanded = expandedGroups[group.title] ?? true;

          return (
            <div
              key={group.title}
              className="rounded-lg border border-border bg-card overflow-hidden"
            >
              <div className="flex items-center justify-between px-2.5 py-1.5 bg-muted/40">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => toggleGroupSelection(groupUrls)}
                    aria-label={`Toggle all ${group.title}`}
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                      allSelected || someSelected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-input bg-background'
                    }`}
                  >
                    {allSelected ? (
                      <Check className="h-3 w-3 stroke-[3]" />
                    ) : someSelected ? (
                      <Minus className="h-3 w-3 stroke-[3]" />
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleGroupExpand(group.title)}
                    className="flex items-center gap-1.5 text-left text-xs font-bold text-foreground truncate flex-1"
                  >
                    <span className="truncate">{group.title}</span>
                    <span className="text-[10px] font-medium text-muted-foreground shrink-0">
                      ({selectedCount}/{groupUrls.length})
                    </span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroupExpand(group.title)}
                  className="p-0.5 text-muted-foreground hover:text-foreground"
                  aria-label={`Expand ${group.title}`}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {isExpanded && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 p-2 border-t border-border/60">
                  {group.items.map((subItem) => {
                    const isChecked = selectedSet.has(subItem.url);
                    return (
                      <label
                        key={subItem.url}
                        className={`flex items-center gap-2 rounded-md px-2 py-1 text-[11px] cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-primary/10 text-foreground font-semibold'
                            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleItemSelection(subItem.url)}
                          className="h-3.5 w-3.5 rounded border-input accent-primary cursor-pointer shrink-0"
                        />
                        <span className="truncate">{subItem.title}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-[10px] text-muted-foreground leading-tight">
        Only the checked tabs &amp; sub-menus will appear in the sidebar and be accessible to this user.
      </p>
    </div>
  );
}
