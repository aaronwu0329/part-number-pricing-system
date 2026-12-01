import {matchesProductLookup} from './lib/productLookup';
import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export interface DownwardSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface DownwardSelectProps {
  ariaLabel: string;
  value: string;
  options: DownwardSelectOption[];
  disabled?: boolean;
  onChange: (value: string, group?: string) => void;
  groups?: Array<{ value: string; label: string; options: DownwardSelectOption[] }>;
  selectedGroup?: string;
  className?: string;
  searchable?: boolean;
  overlay?: boolean;
}

export default function DownwardSelect({ ariaLabel, value, options, disabled = false, onChange, className = '', searchable = false, overlay = false, groups, selectedGroup }: DownwardSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];
  const normalizedSearch = search.trim().toLocaleLowerCase().replace(/\s+/g, '');
  const filteredOptions = useMemo(() => {
    if (!normalizedSearch) return options;
    return options
      .filter((option) => matchesProductLookup(option.value, search) || `${option.value} ${option.label}`.toLocaleLowerCase().replace(/\s+/g, '').includes(normalizedSearch))
      .sort((left, right) => {
        const leftStarts = left.value.toLocaleLowerCase().replace(/\s+/g, '').startsWith(normalizedSearch);
        const rightStarts = right.value.toLocaleLowerCase().replace(/\s+/g, '').startsWith(normalizedSearch);
        return Number(rightStarts) - Number(leftStarts);
      });
  }, [normalizedSearch, options]);
  const visibleOptions = useMemo(() => {
    if (searchable || !normalizedSearch) return filteredOptions;
    const matches = new Set(filteredOptions);
    return [...filteredOptions, ...options.filter((option) => !matches.has(option))];
  }, [filteredOptions, normalizedSearch, options, searchable]);
  const visibleGroups = groups?.map((group) => ({ ...group, options: group.options.filter((option) =>
    !normalizedSearch || matchesProductLookup(option.value, search) || `${option.value} ${option.label} ${group.label}`.toLocaleLowerCase().replace(/\s+/g, '').includes(normalizedSearch)
  ) })).filter((group) => group.options.length > 0);

  const closeMenu = () => {
    setOpen(false);
    setSearch('');
    setExpandedGroup(null);
  };

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) closeMenu();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => {
    if (open && searchable) window.requestAnimationFrame(() => searchRef.current?.focus());
  }, [open, searchable]);

  useEffect(() => {
    if (disabled) closeMenu();
  }, [disabled]);

  return (
    <div ref={rootRef} className={`relative ${className}`} data-downward-select data-value={value} data-typeahead={search}>
      <select
        aria-label={ariaLabel}
        className="pointer-events-none absolute h-px w-px opacity-0"
        tabIndex={-1}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => <option key={`${option.value}-${option.label}`} value={option.value} disabled={option.disabled}>{option.label}</option>)}
      </select>
      <button
        type="button"
        role="combobox"
        aria-label={`開啟${ariaLabel}選單`}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => {
          if (open) closeMenu();
          else setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            event.preventDefault();
            setSearch((current) => `${current}${event.key}`);
            setOpen(true);
            return;
          }
          if (!searchable && event.key === 'Backspace' && search) {
            event.preventDefault();
            setSearch((current) => current.slice(0, -1));
            return;
          }
          if (!searchable && event.key === 'Enter' && open && search) {
            const first = filteredOptions.find((option) => !option.disabled);
            if (first) {
              event.preventDefault();
              onChange(first.value);
              closeMenu();
            }
          }
        }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-3 py-3 text-left text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
      >
        <span className={selectedGroup ? 'min-w-0 whitespace-normal break-words' : 'min-w-0 truncate'}>
          {selectedGroup && <span className="mb-1 block text-xs font-semibold text-blue-700">{groups?.find((group) => group.value === selectedGroup)?.label ?? selectedGroup}</span>}
          {selected?.label ?? '尚未決定／不限'}
        </span>
        <ChevronDown className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} size={17} />
      </button>
      {open && <div className={`${overlay ? 'absolute inset-x-0 top-full z-50 ' : ''}mt-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xl`}>
        {searchable && <input
          ref={searchRef}
          type="search"
          aria-label={`${ariaLabel}搜尋`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              const firstGroup = visibleGroups?.[0];
              const first = groups ? firstGroup?.options.find((option) => !option.disabled) : filteredOptions.find((option) => !option.disabled);
              if (first) {
                event.preventDefault();
                onChange(first.value, firstGroup?.value);
                closeMenu();
              }
            }
          }}
          placeholder="輸入中文或英文快速搜尋"
          className="mb-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />}
        <div role="listbox" aria-label={`${ariaLabel}選項`} className="max-h-56 overflow-y-auto overscroll-contain">
        {(groups ? visibleOptions.filter((option) => !option.value || option.disabled) : visibleOptions).map((option) => (
          <button
            key={`${option.value}-${option.label}`}
            type="button"
            role="option"
            aria-selected={option.value === value}
            data-option-value={option.value}
            disabled={option.disabled}
            onClick={() => {
              onChange(option.value);
              closeMenu();
            }}
            className="flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
          >
            <span>{option.label}</span>
            {option.value === value && <Check className="mt-0.5 shrink-0 text-blue-700" size={15} />}
          </button>
        ))}
        {visibleGroups?.map((group) => <div role="group" aria-label={group.label} key={group.value}>
          <button type="button" aria-expanded={Boolean(normalizedSearch) || expandedGroup === group.value} onClick={() => setExpandedGroup((current) => current === group.value ? null : group.value)} className="flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-bold text-blue-800 hover:bg-blue-50">
            <span>{group.label}</span><ChevronDown size={16} className={`transition-transform ${normalizedSearch || expandedGroup === group.value ? 'rotate-180' : ''}`} />
          </button>
          {(normalizedSearch || expandedGroup === group.value) && group.options.map((option) => <button
            key={option.value} type="button" role="option" aria-selected={option.value === value && group.value === selectedGroup} data-option-value={option.value} data-platform={group.value}
            onClick={() => { onChange(option.value, group.value); closeMenu(); }}
            className="flex w-full items-start justify-between gap-2 rounded-lg py-2 pl-6 pr-3 text-left text-sm text-slate-700 hover:bg-blue-50">
            <span>{option.label}</span>{option.value === value && group.value === selectedGroup && <Check size={15} className="mt-0.5 shrink-0 text-blue-700" />}
          </button>)}
        </div>)}
        {searchable && (groups ? !visibleGroups?.length : filteredOptions.length === 0) && <div className="px-3 py-4 text-center text-sm text-slate-500">找不到符合的選項</div>}
        </div>
      </div>}
    </div>
  );
}
