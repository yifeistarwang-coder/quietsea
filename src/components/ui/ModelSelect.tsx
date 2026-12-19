import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Cpu, Search, X } from 'lucide-react';
import type { AgentModelOption } from '../../types';
import './ModelSelect.css';

interface ModelSelectProps {
  value: string; // '' means follow default
  models?: AgentModelOption[];
  defaultLabel?: string; // label for '' option, e.g. 'CLI 默认' or '跟随全局默认'
  defaultHint?: string;  // hint shown under '' option (e.g. actual default model id)
  triggerFallback?: string; // compact label on trigger when value === ''
  onChange: (model: string) => void;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
  full?: boolean;
  placement?: 'top' | 'bottom';
  align?: 'left' | 'right';
  disabled?: boolean;
  allowCustom?: boolean;
}

interface MenuCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxListHeight: number;
}

function compactModelLabel(modelId: string): string {
  const clean = modelId.trim();
  if (!clean) return '';
  const parts = clean.split('/');
  if (parts.length >= 3) return parts.slice(1).join('/');
  return clean;
}

function isValidCustomModel(raw: string): boolean {
  const trimmed = raw.trim();
  return Boolean(
    trimmed &&
      trimmed.length <= 140 &&
      !trimmed.startsWith('-') &&
      !/[\s\u0000-\u001f\u007f]/.test(trimmed),
  );
}

export const ModelSelect: React.FC<ModelSelectProps> = ({
  value,
  models = [],
  defaultLabel = 'CLI 默认',
  defaultHint,
  triggerFallback,
  onChange,
  ariaLabel = '选择模型',
  className = '',
  compact = false,
  full = false,
  placement = 'bottom',
  align = 'left',
  disabled = false,
  allowCustom = true,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const gap = 5;
    const chromeHeight = 82; // search row + footer + padding
    const desiredWidth = Math.min(340, Math.max(260, rect.width), vw - margin * 2);

    let left = align === 'right' ? rect.right - desiredWidth : rect.left;
    left = Math.max(margin, Math.min(left, vw - desiredWidth - margin));

    const spaceBelow = vh - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const preferTop = placement === 'top';
    const openTop = preferTop
      ? spaceAbove >= 180 || spaceAbove > spaceBelow
      : spaceBelow < 220 && spaceAbove > spaceBelow;

    const available = openTop ? spaceAbove : spaceBelow;
    const maxListHeight = Math.max(96, Math.min(260, available - chromeHeight));

    setCoords(
      openTop
        ? { left, width: desiredWidth, bottom: vh - rect.top + gap, maxListHeight }
        : { left, width: desiredWidth, top: rect.bottom + gap, maxListHeight },
    );
  }, [align, placement]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setCoords(null);
      return;
    }
    const focusTimer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 20);
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onReposition = () => updatePosition();
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  const trimmedQuery = query.trim();
  const filteredModels = useMemo(() => {
    if (!trimmedQuery) return models;
    const lower = trimmedQuery.toLowerCase();
    return models.filter((m) =>
      `${m.id} ${m.label} ${m.provider || ''}`.toLowerCase().includes(lower),
    );
  }, [models, trimmedQuery]);

  const exactExists = useMemo(
    () =>
      Boolean(
        trimmedQuery &&
          models.some((m) => m.id.toLowerCase() === trimmedQuery.toLowerCase()),
      ),
    [models, trimmedQuery],
  );

  const selectedEntry = useMemo(
    () => models.find((m) => m.id === value),
    [models, value],
  );

  const triggerText = value
    ? compact
      ? compactModelLabel(selectedEntry?.label || value)
      : selectedEntry
      ? selectedEntry.provider && !selectedEntry.label.startsWith(`${selectedEntry.provider}/`)
        ? `${selectedEntry.provider}/${selectedEntry.label}`
        : selectedEntry.label
      : value
    : triggerFallback ||
      (compact
        ? defaultHint
          ? compactModelLabel(defaultHint)
          : '默认模型'
        : defaultHint
        ? `${defaultLabel} · ${compactModelLabel(defaultHint)}`
        : defaultLabel);

  const isUsingDefault = !value;

  const choose = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
  };

  const menuEl =
    open && coords
      ? createPortal(
          <div
            ref={menuRef}
            className={`msel-menu is-portal ${coords.bottom !== undefined ? 'is-top' : 'is-bottom'}`}
            style={{
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
            }}
            role="listbox"
            aria-label={ariaLabel}
          >
            <div className="msel-search-row">
              <Search size={12} className="msel-search-icon" />
              <input
                ref={searchRef}
                type="text"
                className="msel-search-input"
                placeholder={models.length ? `搜索 ${models.length} 个模型或输入 ID…` : '输入自定义模型 ID…'}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filteredModels.length === 1) {
                      choose(filteredModels[0].id);
                    } else if (allowCustom && isValidCustomModel(trimmedQuery) && !exactExists) {
                      choose(trimmedQuery);
                    }
                  }
                }}
              />
              {query && (
                <button
                  type="button"
                  className="msel-clear-btn"
                  aria-label="清空搜索"
                  onClick={() => setQuery('')}
                >
                  <X size={11} />
                </button>
              )}
            </div>

            <div className="msel-list" style={{ maxHeight: `${coords.maxListHeight}px` }}>
              {!trimmedQuery && (
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  className={`msel-option ${!value ? 'active' : ''}`}
                  onClick={() => choose('')}
                >
                  <span className="msel-opt-main">
                    <span className="msel-opt-title">
                      <span className="msel-opt-label is-default">{defaultLabel}</span>
                    </span>
                    {defaultHint && <span className="msel-opt-meta">{defaultHint}</span>}
                  </span>
                  <span className="msel-opt-check">{!value && <Check size={13} strokeWidth={2.5} />}</span>
                </button>
              )}

              {allowCustom && isValidCustomModel(trimmedQuery) && !exactExists && (
                <button
                  type="button"
                  role="option"
                  aria-selected={value === trimmedQuery}
                  className={`msel-option ${value === trimmedQuery ? 'active' : ''}`}
                  onClick={() => choose(trimmedQuery)}
                >
                  <span className="msel-opt-main">
                    <span className="msel-opt-title">
                      <span className="msel-opt-label">{trimmedQuery}</span>
                      <span className="msel-badge">自定义</span>
                    </span>
                    <span className="msel-opt-meta">使用输入的模型标识（支持 :thinking 后缀）</span>
                  </span>
                  <span className="msel-opt-check">
                    {value === trimmedQuery && <Check size={13} strokeWidth={2.5} />}
                  </span>
                </button>
              )}

              {filteredModels.map((m) => {
                const active = m.id === value;
                const metaParts = [
                  m.provider,
                  m.contextWindow ? `${m.contextWindow}` : '',
                  typeof m.thinking === 'string'
                    ? `思考: ${m.thinking}`
                    : m.thinking === true
                    ? '支持思考'
                    : '',
                ].filter(Boolean);
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`msel-option ${active ? 'active' : ''}`}
                    onClick={() => choose(m.id)}
                  >
                    <span className="msel-opt-main">
                      <span className="msel-opt-title">
                        <span className="msel-opt-label">{m.label}</span>
                        {m.isDefault && <span className="msel-badge">默认</span>}
                      </span>
                      {metaParts.length > 0 && (
                        <span className="msel-opt-meta">{metaParts.join(' · ')}</span>
                      )}
                    </span>
                    <span className="msel-opt-check">{active && <Check size={13} strokeWidth={2.5} />}</span>
                  </button>
                );
              })}

              {filteredModels.length === 0 && !(allowCustom && isValidCustomModel(trimmedQuery)) && (
                <div className="msel-empty">
                  {models.length === 0 ? '未检测到本地模型列表，可直接输入模型 ID' : '没有匹配的模型'}
                </div>
              )}
            </div>

            <div className="msel-foot">
              <span>{models.length ? `共 ${models.length} 个可用模型` : '支持手动输入模型 ID'}</span>
              <span>ESC 关闭</span>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      className={`msel-wrap ${compact ? 'msel-compact' : ''} ${full ? 'msel-full' : ''} ${className}`}
      ref={rootRef}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`msel-trigger ${open ? 'is-open' : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        title={value ? `模型：${value}` : defaultHint ? `${defaultLabel}（${defaultHint}）` : defaultLabel}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="msel-trigger-main">
          <Cpu size={compact ? 11 : 13} className="msel-icon" />
          <span className={`msel-trigger-label ${isUsingDefault && !defaultHint ? 'is-default' : ''}`}>
            {triggerText}
          </span>
        </span>
        <ChevronDown size={compact ? 11 : 13} className="msel-chevron" />
      </button>
      {menuEl}
    </div>
  );
};
