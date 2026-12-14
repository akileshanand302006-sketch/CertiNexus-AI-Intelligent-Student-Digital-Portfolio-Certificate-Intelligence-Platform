import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { Command } from 'cmdk';
import { Check, ChevronDown, LayoutGrid, List, Search, X } from 'lucide-react';
import GlassSurface from '../common/GlassSurface.jsx';
import SegmentedTabs from './SegmentedTabs.jsx';
import { getCategoryMeta } from '../../lib/categoryMeta.js';

export default function FilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search...',
  enableShortcut = false,
  tabs,
  activeTab,
  onTabChange,
  tabLayoutId,
  sortValue,
  sortOptions,
  onSortChange,
  viewMode,
  onViewModeChange,
  activeChips = [],
  onClearAll,
  rightSlot,
}) {
  const inputRef = useRef(null);

  useEffect(() => {
    if (!enableShortcut) return undefined;
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enableShortcut]);

  return (
    <GlassSurface
      width="100%"
      height="auto"
      borderRadius={16}
      blur={10}
      opacity={0.93}
      displace={0.3}
      backgroundOpacity={0.1}
      saturation={1.15}
      refraction={false}
      className="glass-surface--panel"
      style={{ width: '100%' }}
    >
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '10px 12px', width: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        {onSearchChange && (
          <div
            style={{
              position: 'relative',
              flex: '1 1 240px',
              minWidth: '210px',
            }}
          >
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-3)',
                pointerEvents: 'none',
              }}
            />
            <input
              ref={inputRef}
              type="text"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="uk-search-input"
              style={{
                paddingRight: searchValue ? '34px' : enableShortcut ? '64px' : '12px',
              }}
            />
            {searchValue ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-3)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  padding: '4px',
                }}
              >
                <X size={14} />
              </button>
            ) : enableShortcut ? (
              <kbd
                style={{
                  position: 'absolute',
                  right: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: '0.68rem',
                  fontFamily: "'JetBrains Mono', monospace",
                  color: 'var(--text-3)',
                  padding: '2px 6px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  background: 'var(--surface-1)',
                  pointerEvents: 'none',
                }}
              >
                Ctrl+K
              </kbd>
            ) : null}
          </div>
        )}

        {sortOptions && sortOptions.length > 0 && onSortChange && (
          <select
            value={sortValue}
            onChange={(e) => onSortChange(e.target.value)}
            aria-label="Sort items"
            style={{
              height: '38px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
              color: 'var(--text-1)',
              fontSize: '0.82rem',
              cursor: 'pointer',
            }}
          >
            {sortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        {onViewModeChange && (
          <div
            role="group"
            aria-label="View mode"
            style={{
              display: 'inline-flex',
              padding: '3px',
              borderRadius: '10px',
              border: '1px solid var(--border)',
              background: 'var(--surface-2)',
            }}
          >
            {[
              { id: 'grid', icon: LayoutGrid, label: 'Grid view' },
              { id: 'list', icon: List, label: 'List view' },
            ].map((mode) => {
              const Icon = mode.icon;
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  aria-label={mode.label}
                  onClick={() => onViewModeChange(mode.id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '32px',
                    height: '30px',
                    borderRadius: '7px',
                    border: 'none',
                    cursor: 'pointer',
                    background: active ? 'color-mix(in srgb, var(--primary) 20%, var(--surface-1))' : 'transparent',
                    color: active ? 'var(--primary-hi)' : 'var(--text-2)',
                  }}
                >
                  <Icon size={15} />
                </button>
              );
            })}
          </div>
        )}

        {rightSlot}
      </div>

      {tabs && tabs.length > 0 && onTabChange && (
        <SegmentedTabs
          tabs={tabs}
          value={activeTab}
          onChange={onTabChange}
          layoutId={tabLayoutId}
        />
      )}

      {activeChips.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: 'var(--radius-pill)',
                border: '1px solid color-mix(in srgb, var(--primary) 30%, var(--border))',
                background: 'color-mix(in srgb, var(--primary) 12%, transparent)',
                color: 'var(--primary-hi)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <span>{chip.label}</span>
              <X size={12} />
            </button>
          ))}
          {onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text-3)',
                fontSize: '0.75rem',
                cursor: 'pointer',
                textDecoration: 'underline',
              }}
            >
              Clear all
            </button>
          )}
        </div>
      )}
    </div>
    </GlassSurface>
  );
}

export function DocumentCombobox({
  documents = [],
  selectedIds = [],
  onChange,
  totalUniqueSkills = 0,
}) {
  const [open, setOpen] = useState(false);

  const grouped = useMemo(() => {
    const groups = new Map();
    documents.forEach((doc) => {
      const meta = getCategoryMeta(doc.category, doc.docType);
      if (!groups.has(meta.label)) {
        groups.set(meta.label, []);
      }
      groups.get(meta.label).push({ doc, meta });
    });
    return Array.from(groups.entries());
  }, [documents]);

  const toggleDoc = (docId) => {
    if (!onChange) return;
    if (selectedIds.includes(docId)) {
      onChange(selectedIds.filter((id) => id !== docId));
    } else {
      onChange([...selectedIds, docId]);
    }
  };

  const label = selectedIds.length === 0
    ? `All Documents (${documents.length}) — ${totalUniqueSkills} unique skills`
    : selectedIds.length === 1
      ? `${documents.find((d) => d.id === selectedIds[0])?.title || '1 document selected'}`
      : `${selectedIds.length} documents selected`;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            height: '38px',
            minWidth: '250px',
            maxWidth: '100%',
            padding: '0 12px',
            borderRadius: '10px',
            border: '1px solid var(--border-strong)',
            background: 'var(--surface-2)',
            color: 'var(--text-1)',
            fontSize: '0.82rem',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {label}
          </span>
          <ChevronDown size={14} style={{ color: 'var(--text-3)', flexShrink: 0 }} />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="uk-popover-content"
          sideOffset={6}
          align="start"
          style={{ width: '340px', maxWidth: 'calc(100vw - 32px)' }}
        >
          <Command className="ei-cmdk-root">
            <Command.Input placeholder="Filter source credentials..." className="ei-cmdk-input" />
            <Command.List className="ei-cmdk-list">
              <Command.Empty style={{ padding: '12px', fontSize: '0.78rem', color: 'var(--text-3)', textAlign: 'center' }}>
                No matching documents
              </Command.Empty>

              <Command.Item
                value="__all__"
                onSelect={() => onChange?.([])}
                className="ei-cmdk-item"
              >
                <span style={{ fontWeight: 600 }}>All Documents ({documents.length})</span>
                {selectedIds.length === 0 && <Check size={14} style={{ color: 'var(--primary-hi)' }} />}
              </Command.Item>

              {grouped.map(([groupLabel, items]) => (
                <Command.Group key={groupLabel} heading={groupLabel} className="ei-cmdk-group">
                  {items.map(({ doc, meta }) => {
                    const Icon = meta.icon;
                    const checked = selectedIds.includes(doc.id);
                    return (
                      <Command.Item
                        key={doc.id}
                        value={`${doc.title} ${groupLabel}`}
                        onSelect={() => toggleDoc(doc.id)}
                        className="ei-cmdk-item"
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                          <Icon size={13} style={{ color: meta.color, flexShrink: 0 }} />
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {doc.title}
                          </span>
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                          <span className="tabular-nums" style={{ fontSize: '0.72rem', color: 'var(--text-3)' }}>
                            {doc.skillCount}
                          </span>
                          <span
                            style={{
                              width: '15px',
                              height: '15px',
                              borderRadius: '4px',
                              border: `1px solid ${checked ? 'var(--primary-hi)' : 'var(--border-strong)'}`,
                              background: checked ? 'var(--primary)' : 'transparent',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#fff',
                            }}
                          >
                            {checked && <Check size={11} />}
                          </span>
                        </span>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
