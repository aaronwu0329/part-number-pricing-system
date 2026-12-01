import { makeQuote, purchaseMonths, type Family } from './lib/sqoPricing';
import { downloadSqo } from './lib/sqoWorkbook';
import { Calculator, ChevronLeft, ChevronRight, Database, FilterX, HelpCircle, LoaderCircle, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { CatalogFacetDefinition, CatalogFacetKey, CatalogItem, CatalogSearchResponse } from './api/types';
import CatalogPricingDialog, { type SavedCatalogPricing } from './CatalogPricingDialog';
import DownwardSelect, { type DownwardSelectOption } from './DownwardSelect';
import { billingOptionLabel, calculateCatalogPrice, pricingUnitLabel } from './lib/catalogPricing';
import { queryAfterFacetClear, stateAfterCatalogReset, stateAfterCatalogTyping } from './catalogInputState';
import type { PriceLevel } from './lib/types';
import { normalizePartNumber } from './lib/catalogMetadata';

const guidedKeys: CatalogFacetKey[] = ['productTradename', 'deploymentModel', 'productName', 'purchaseCategory', 'chargeUnit', 'productEdition'];
const advancedKeys: CatalogFacetKey[] = ['environment', 'softwareBrand', 'partType', 'priceCoverage'];
const primaryKey: CatalogFacetKey = 'productTradename';

const fieldHelp: Partial<Record<CatalogFacetKey, string>> = {
  productTradename: '展開 Data Platform 或 Automation Platform，再選產品家族；也可以直接搜尋產品。',
  deploymentModel: '選擇雲端代管或自行管理；未指定代表來源不足以判定部署方式，仍可用料號查詢。',
  purchaseCategory: '買斷包含永久授權與維護續約；授權訂閱為 Subscription License。選項依目前料號動態顯示。',
  chargeUnit: '例如使用者、核心、資源單位、伺服器或安裝實例。',
  productEdition: '依 CSV 產品名稱與料號說明辨識，例如 Essentials、Standard、Advanced 或 Enterprise。',
  productName: '選擇實際產品、版本或設備型號。',
  environment: '依產品名稱、平台與料號說明辨識，例如 IBM Z／大型主機、Linux、Windows、x86 或 OpenShift。'
};

const priceLevels: { value: PriceLevel; label: string }[] = [
  { value: 'srp_ref', label: 'SRP 參考價' },
  { value: 'svp_bl', label: 'SVP BL' }, { value: 'svp_d', label: 'SVP D' },
  { value: 'svp_e', label: 'SVP E' }, { value: 'svp_f', label: 'SVP F' },
  { value: 'svp_g', label: 'SVP G' }, { value: 'svp_h', label: 'SVP H' },
  { value: 'svp_i', label: 'SVP I' }, { value: 'svp_j', label: 'SVP J' },
  { value: 'svp_ed', label: 'SVP ED' }, { value: 'svp_gv', label: 'SVP GV' }
];

const integer = new Intl.NumberFormat('zh-TW');
const money = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

interface AutoSelection {
  value: string;
  label: string;
}

function priceLabel(currency: string, min: number | null, max: number | null): string {
  if (min === null) return '未提供價格';
  if (max !== null && max !== min) return `${currency} ${money.format(min)}～${money.format(max)}`;
  return `${currency} ${money.format(min)}`;
}

function savedPriceLabel(selection: SavedCatalogPricing): string {
  return `${selection.calculation.selectedVariant.currency} ${money.format(selection.estimate)}`;
}

function savedBillingLabel(selection: SavedCatalogPricing): string {
  return selection.billingOption ? ` · ${billingOptionLabel(selection.billingOption)}` : '';
}

function savedEstimateLabel(selection: SavedCatalogPricing): string {
  return `期間估算總價（${purchaseMonths(selection.terms)} 個月）`;
}

function friendlyOption(key: CatalogFacetKey, value: string): string {
  if (key === 'purchaseCategory' && value === '買斷') return 'Perpetual 買斷';
  if (key === 'priceCoverage') {
    if (/^months?$/i.test(value.trim())) return '月';
    if (/^years?$/i.test(value.trim())) return '年';
  }
  if (key !== 'chargeUnit') return value;
  const translations: Array<[RegExp, string]> = [
    [/Processor Value Unit/i, '處理器價值單位（PVU）'],
    [/Virtual Processor Core|\bVPC\b/i, '虛擬處理器核心（VPC）'],
    [/Resource Unit|\bRU\b/i, '資源單位（RU）'],
    [/Authorized User|Named User|User/i, '授權使用者'],
    [/Managed Virtual Server|\bMVS\b/i, '受管虛擬伺服器（MVS）'],
    [/Install/i, '安裝實例'],
    [/Connector/i, '連接器'],
    [/Appliance/i, '硬體設備'],
    [/Terabyte|\bTB\b/i, '資料容量（TB）']
  ];
  const translated = translations.find(([pattern]) => pattern.test(value))?.[1];
  return translated ? `${translated}｜${value}` : value;
}

interface CatalogExplorerProps {
  initialQuery?: string;
  aiModel?: string;
  initialFilters?: Partial<Record<CatalogFacetKey,string>>;
  queryValue?: string;
  onQueryChange?: (value: string) => void;
  embedded?: boolean;
}

export default function CatalogExplorer({ queryValue, onQueryChange, initialQuery = '', initialFilters = {}, aiModel, embedded = false }: CatalogExplorerProps = {}) {
  const [internalQuery, setInternalQuery] = useState(initialQuery);
  const query = queryValue ?? internalQuery;
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [manualFilters, setManualFilters] = useState<Partial<Record<CatalogFacetKey, string>>>(initialFilters);
  const [priceLevel, setPriceLevel] = useState<PriceLevel>('srp_ref');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<CatalogSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pricingItem, setPricingItem] = useState<CatalogItem | null>(null);
  const [savedPricing, setSavedPricing] = useState<Record<string, SavedCatalogPricing>>({});
  const [exporting, setExporting] = useState(false);
  const [sqoStatus, setSqoStatus] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => setPage(1), [debouncedQuery, manualFilters, priceLevel]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    fetch(aiModel === undefined ? '/api/catalog-search' : '/api/novice-ai/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model:aiModel, query: debouncedQuery, filters: manualFilters, priceLevel, page, pageSize: 30 }),
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error ?? '料號查詢失敗');
        return response.json() as Promise<CatalogSearchResponse>;
      })
      .then(setData)
      .catch((reason) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return;
        setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [debouncedQuery, manualFilters, priceLevel, page, aiModel]);

  useEffect(() => {
    if (!data || data.priceLevel !== priceLevel) return;
    const items = new Map((data.displayPage?.items ?? data.items).map((item) => [item.partNumber, item]));
    setSavedPricing((current) => {
      let changed = false;
      const next = { ...current };
      for (const [partNumber, selection] of Object.entries(current)) {
        const item = items.get(partNumber);
        if (!item || selection.perpetual) continue;
        const variants = item.pricingVariants.filter((variant) =>
          variant.chargeUnit === selection.chargeUnit
          && (!selection.priceCoverage || variant.priceCoverage === selection.priceCoverage)
        );
        const calculation = calculateCatalogPrice(variants, selection.quantity, selection.chargeUnit);
        if (!calculation) continue;
        if (selection.priceLevel !== priceLevel || selection.calculation.total !== calculation.total || selection.calculation.unitPrice !== calculation.unitPrice) {
          const quote = makeQuote(item, selection.quantity, calculation, null, selection.terms);
          if (quote.error) continue;
          next[partNumber] = { ...selection, priceLevel, calculation, lines: quote.lines, estimate: quote.total };
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [data, priceLevel]);

  useEffect(() => {
    if (!data || data.priceLevel !== priceLevel) return;
    const controller = new AbortController();
    for (const item of data.displayPage?.items ?? data.items) {
      const previous = savedPricing[item.partNumber];
      if (!previous || previous.priceLevel === priceLevel || !previous.perpetual) continue;
      fetch('/api/perpetual/' + encodeURIComponent(item.partNumber) + '?level=' + priceLevel, {signal: controller.signal})
        .then(async response => {
          if (!response.ok) throw Error();
          const family = await response.json() as Family | null;
          const calculation = calculateCatalogPrice(item.pricingVariants, previous.quantity, previous.chargeUnit);
          if (!family || !calculation || controller.signal.aborted) return;
          const quote = makeQuote(item, previous.quantity, calculation, family, previous.terms);
          if (quote.error) return;
          setSavedPricing(current => current[item.partNumber] !== previous ? current : {
            ...current, [item.partNumber]: { ...previous, priceLevel, calculation, lines: quote.lines, estimate: quote.total }
          });
        }).catch(() => { if (!controller.signal.aborted) setSqoStatus('料號價格更新失敗，請重新開啟估價。'); });
    }
    return () => controller.abort();
  }, [data, priceLevel, savedPricing]);

  const selectedCount = useMemo(() => Object.values(manualFilters).filter(Boolean).length, [manualFilters]);
  const hasCriteria = Boolean(query.trim() || selectedCount);
  const responseIsCurrent = Boolean(data && data.interpretation.originalQuery === query.trim() && data.priceLevel === priceLevel);
  const displayedPricing = useMemo(() => Object.fromEntries(Object.entries(savedPricing)
    .filter(([, selection]) => selection.priceLevel === priceLevel)) as Record<string, SavedCatalogPricing>, [priceLevel, savedPricing]);
  const definitions = useMemo(() => new Map(data?.facetDefinitions.map((definition) => [definition.key, definition]) ?? []), [data]);
  const autoSelections = useMemo(() => {
    const selections: Partial<Record<CatalogFacetKey, AutoSelection>> = {};
    if (!data || query.trim() !== data.interpretation.originalQuery) return selections;
    const add = (key: CatalogFacetKey, label: string, requestedValue: string) => {
      if (manualFilters[key]) return;
      const exact = data.facets[key].find((option) => option.value === requestedValue)?.value;
      selections[key] = { value: exact ?? `__auto__${key}`, label: friendlyOption(key, label) };
    };
    for (const condition of data.interpretation.recognized.filter((item) => item.applied)) {
      if (condition.key === 'deploymentModel') add('deploymentModel', condition.value, condition.value);
      if (condition.key === 'purchaseCategory') add('purchaseCategory', condition.value, condition.value);
      if (condition.key === 'chargeUnit') add('chargeUnit', condition.value, condition.value);
      if (condition.key === 'billingTerm') {
        const coverage = condition.value === '月繳' ? 'Month' : 'Year';
        add('priceCoverage', coverage, coverage);
      }
    }
    for (const [key, value] of Object.entries(data.interpretation.suggestedFilters) as [CatalogFacetKey, string][]) {
      add(key, value, value);
    }
    if (data.interpretation.productQuery && !manualFilters.productTradename && !selections.productTradename) {
      const familyOptions = data.facets.productTradename;
      if (familyOptions.length > 1 && /^red[\s-]*hat$/i.test(query.trim())) {
        selections.productTradename = { value: '__auto__redhat', label: `Red Hat（${familyOptions.length} 個產品家族）` };
      }
      if (familyOptions.length === 1) {
        selections.productTradename = { value: familyOptions[0].value, label: familyOptions[0].value };
      }
    }
    if (data.facets.productName.length === 1 && !manualFilters.productName && !selections.productName) {
      selections.productName = { value: data.facets.productName[0].value, label: data.facets.productName[0].value };
    }
    return selections;
  }, [data, manualFilters, query]);

  useEffect(() => {
    if (advancedKeys.some((key) => Boolean(autoSelections[key]))) setAdvancedOpen(true);
  }, [autoSelections]);

  const resetAll = () => {
    const next = stateAfterCatalogReset();
    setManualFilters(next.manualFilters);
    if (onQueryChange) onQueryChange(next.query);
    else setInternalQuery(next.query);
    setSavedPricing({});
    setAdvancedOpen(false);
  };
  const updateQuery = (value: string) => {
    const next = stateAfterCatalogTyping(value);
    if (onQueryChange) onQueryChange(next.query);
    else setInternalQuery(next.query);
    setManualFilters(next.manualFilters);
  };
  const updateFilter = (key: CatalogFacetKey, value: string) => {
    if (!value) {
      const terms = [
        ...(data?.interpretation.removableTerms[key] ?? []),
        manualFilters[key] ?? '',
        autoSelections[key]?.label ?? ''
      ];
      const nextQuery = queryAfterFacetClear(query, terms);
      if (onQueryChange) onQueryChange(nextQuery);
      else setInternalQuery(nextQuery);
      setManualFilters((current) => {
        const next = { ...current };
        delete next[key];
        if (key === 'productTradename') delete next.platform;
        return next;
      });
      return;
    }
    setManualFilters((current) => {
      const next = { ...current };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };
  const field = (key: CatalogFacetKey, step?: number) => {
    const definition = definitions.get(key) as CatalogFacetDefinition | undefined;
    if (!definition || !data) return null;
    const autoSelection = autoSelections[key];
    const showOtherFilters = key === primaryKey && selectedCount > 0 && !manualFilters[key] && !autoSelection;
    const exactPartSearch = data.items.length === 1 && normalizePartNumber(query) === data.items[0].partNumber;
    const editionUnavailable = (key === 'productEdition' || exactPartSearch) && data.facets[key].length === 0;
    const unavailableLabel = key === 'productEdition' ? '此產品的 CSV 未提供版本' : `此料號未提供${definition.label}`;
    const options: DownwardSelectOption[] = [
      ...(showOtherFilters ? [{ value: '__other_filters__', label: '已選擇其他條件', disabled: true }] : []),
      ...(autoSelection?.value.startsWith('__auto__') ? [{ value: autoSelection.value, label: `自動辨識：${autoSelection.label}`, disabled: true }] : []),
      { value: '', label: editionUnavailable ? unavailableLabel : '尚未決定／不限' },
      ...data.facets[key].map((option) => ({
        value: option.value,
        label: `${friendlyOption(key, option.value)}（${integer.format(option.count)} 個料號）`
      }))
    ];
    return (
      <div className="block" key={key}>
        <span className="mb-1.5 flex items-center gap-2 text-sm font-bold text-slate-800">
          {step && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-700 text-xs text-white">{step}</span>}
          {definition.label}
        </span>
        <DownwardSelect
          ariaLabel={definition.label}
          searchable={key === 'productTradename' || key === 'productName'}
          value={manualFilters[key] ?? autoSelection?.value ?? (showOtherFilters ? '__other_filters__' : '')}
          disabled={editionUnavailable}
          options={options}
          groups={key === 'productTradename' ? data.productFamilyGroups?.map((group) => ({ value: group.platform, label: group.label, options: group.options.map((option) => ({ value: option.value, label: `${option.value}（${integer.format(option.count)} 個料號）` })) })) : undefined}
          selectedGroup={key === 'productTradename' ? manualFilters.platform ?? (responseIsCurrent ? data.interpretation.productPlatforms?.join(' ／ ') || data.interpretation.suggestedFilters.platform : undefined) : undefined}
          onChange={(value, group) => {
            if (key === 'productTradename' && value) {
              setManualFilters((current) => {
                const next = { ...current, productTradename: value };
                if (group) next.platform = group;
                else delete next.platform;
                return next;
              });
            } else updateFilter(key, value);
          }}
        />
        <span className={`mt-1.5 block text-xs font-semibold ${manualFilters[key] ? 'text-blue-700' : autoSelection ? 'text-emerald-700' : 'text-slate-400'}`}>
          {editionUnavailable ? `來源：${unavailableLabel}` : manualFilters[key] ? '來源：手動設定' : autoSelection ? `來源：自動辨識（${autoSelection.label}）` : '來源：尚未設定'}
        </span>
        {fieldHelp[key] && <span className="mt-1.5 block text-xs leading-5 text-slate-500">{fieldHelp[key]}</span>}
      </div>
    );
  };

  return (
    <main className={embedded ? '' : 'mx-auto max-w-7xl px-4 py-6 sm:px-6'}>
      <section className={`${embedded ? 'rounded-2xl' : 'rounded-3xl'} bg-gradient-to-br from-slate-950 via-blue-950 to-blue-700 px-6 py-7 text-white shadow-xl sm:px-9`}>
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-blue-200"><Database size={17} />IBM 料號系統｜虛構資料示範</div>
            <h1 className="mt-2 text-2xl font-bold">{embedded ? '依客戶需求找到的候選料號' : '不知道料號也沒關係，先選產品或直接搜尋'}</h1>
            <p className="mt-2 text-sm text-blue-100">{embedded ? '請逐項核對版本、授權類型與計價單位；可繼續篩選，點選料號查看用量及價格。' : '可直接輸入「Demo Queue」、「Demo Cloud」或完整料號；系統會辨識產品、購買需求、部署與計價方式。'}</p>
          </div>
          {data && <div className="grid min-w-fit grid-cols-2 gap-3">
            <div className="rounded-2xl bg-white/10 px-4 py-3"><div className="text-xs text-blue-200">資料庫總料號</div><div className="text-2xl font-bold">{integer.format(data.totalUniqueParts)}</div></div>
            <div className="rounded-2xl bg-white/10 px-4 py-3"><div className="text-xs text-blue-200">目前找到</div><div className="text-2xl font-bold">{hasCriteria && responseIsCurrent ? integer.format(data.displayPage?.parts ?? data.matchedUniqueParts) : '—'}</div></div>
          </div>}
        </div>
      </section>

      <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className={`grid grid-cols-1 gap-3 ${embedded ? 'md:grid-cols-[minmax(0,1fr)_200px]' : 'md:grid-cols-[minmax(0,1fr)_200px]'}`}>
          {embedded ? <div className="flex items-center rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-900"><Search className="mr-2 shrink-0" size={18} />查詢條件同步自上方情境輸入框：<strong className="ml-1 truncate">{query || '尚未輸入'}</strong></div> : <label className="relative block">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={19} />
            <input value={query} onChange={(event) => updateQuery(event.target.value)} className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-4 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" placeholder="例如：DEMO001、Demo Queue、Demo Cloud" />
          </label>}
          <div className="block">
            <DownwardSelect ariaLabel="價格層級" value={priceLevel} onChange={(value) => setPriceLevel(value as PriceLevel)} options={priceLevels} overlay />
            <span className="mt-1.5 block text-center text-[11px] font-semibold text-emerald-700">切換價位會保留需求並自動重算</span>
          </div>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[370px_minmax(0,1fr)]">
        <aside className="min-w-0 h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="font-bold text-slate-950">跟著問題選擇</h2><p className="mt-1 text-xs text-slate-500">不必全部選完，有結果就會立即顯示。</p></div>
            <button type="button" onClick={resetAll} className="flex shrink-0 items-center gap-1 text-xs font-semibold text-blue-700 disabled:text-slate-400" disabled={!selectedCount && !query}><FilterX size={14} />重新開始</button>
          </div>

          <div className="mt-5 space-y-5">{guidedKeys.map((key, index) => field(key, index + 1))}</div>

          <details open={advancedOpen} onToggle={(event) => setAdvancedOpen(event.currentTarget.open)} className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-bold text-slate-700"><SlidersHorizontal size={16} />進階篩選</summary>
            <p className="mt-2 text-xs leading-5 text-slate-500">需要精準比對原始價目欄位時再使用；同樣會和上方條件互相篩選。</p>
            <div className="mt-4 space-y-4">{advancedKeys.map((key) => field(key))}</div>
          </details>
        </aside>

        <section className="min-w-0">
          {sqoStatus && <p role="status" className="mb-3 text-sm text-slate-700">{sqoStatus}</p>}
          {data && responseIsCurrent && data.interpretation.notices?.map(notice => <p key={notice} className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>)}
          {data && responseIsCurrent && data.interpretation.recognized.length > 0 && <div className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <div className="text-xs font-bold text-emerald-900">已從輸入內容辨識</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.interpretation.recognized.map((condition, index) => <span key={`${condition.key}-${condition.value}-${index}`} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${condition.applied ? 'bg-white text-emerald-800' : 'bg-amber-100 text-amber-900'}`}>
                {condition.label}：{condition.value}{condition.applied ? '' : '（採用手動設定）'}
              </span>)}
              {data.interpretation.productQuery && <span className="rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800">產品／型號：{data.interpretation.productQuery}</span>}
            </div>
          </div>}
          {selectedCount > 0 && <div className="mb-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">已選條件：</span>
            {Object.entries(manualFilters).filter((entry): entry is [CatalogFacetKey, string] => Boolean(entry[1])).map(([key, value]) => (
              <button key={key} type="button" onClick={() => updateFilter(key, '')} className="flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800">{definitions.get(key)?.label}：{value}<X size={13} /></button>
            ))}
          </div>}

          {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>}
          <div className="flex min-h-7 items-center justify-between text-sm text-slate-600">
            <span>{data && responseIsCurrent ? (hasCriteria ? `找到 ${integer.format(data.displayPage?.parts ?? data.matchedUniqueParts)} 個唯一料號（${integer.format(data.displayPage?.rows ?? data.matchedRows)} 筆價格資料）` : '請先搜尋，或從左側任選一個條件') : '正在套用新的輸入條件'}</span>
            {loading && <span className="flex items-center gap-2 text-blue-700"><LoaderCircle className="animate-spin" size={16} />更新可選項目</span>}
          </div>

          {hasCriteria && responseIsCurrent && data?.frequentOrderPriority && <p className="mt-3 text-sm text-amber-800">優先顯示符合目前條件的曾下單料號；選齊需求後改依精確條件排序。</p>}
          <div className={`mt-3 space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {hasCriteria && responseIsCurrent && data && (data.displayPage?.items ?? data.items).map((item) => (
              <article key={item.partNumber} onClick={() => setPricingItem(item)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); setPricingItem(item); } }} role="button" tabIndex={0} className={`cursor-pointer rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-blue-300 ${item.frequentlyOrdered ? 'frequent-order-card' : ''}`}>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <div className="flex flex-wrap items-center gap-2"><span className="rounded-lg bg-blue-50 px-2.5 py-1 font-mono text-sm font-bold text-blue-800">{item.partNumber}</span>{item.frequentlyOrdered && <span className="frequent-order-badge" title="歷史下單明細中有此料號">★ 曾下單</span>}{item.variantCount > 1 && <span className="text-xs text-slate-500">含 {item.variantCount} 個價格級距</span>}</div>
                    <div className="mt-1 text-xs text-slate-500">Deal Registration Code：<span className="font-mono font-semibold text-slate-700">{item.dealRegistrationCode || '-'}</span></div>
                    <h3 className="mt-2 font-bold leading-6 text-slate-950">{item.productName || item.productTradename || '未命名產品'}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">{item.description}</p>
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    {displayedPricing[item.partNumber] && <><div className="text-xs font-bold text-emerald-700">{savedEstimateLabel(displayedPricing[item.partNumber])}</div><div className="text-xl font-black text-emerald-700">{savedPriceLabel(displayedPricing[item.partNumber])}</div></>}
                    <div className={`${displayedPricing[item.partNumber] ? 'mt-2 text-sm text-slate-500' : 'font-bold text-blue-800'}`}>原始單價：{priceLabel(item.currency, item.priceMin, item.priceMax)}</div><div className="mt-1 text-xs text-slate-400">{priceLevel.toUpperCase()}</div>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600">
                  {[item.productTradename, item.productEdition, item.environment, item.partType, item.chargeUnit, item.priceCoverage].filter(Boolean).map((value, index) => <span className="rounded-full bg-slate-100 px-2.5 py-1" key={`${value}-${index}`}>{value}</span>)}
                </div>
                {displayedPricing[item.partNumber] ? <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                  <span className="font-semibold">已設定 {displayedPricing[item.partNumber].quantity} {pricingUnitLabel(displayedPricing[item.partNumber].chargeUnit)}{savedBillingLabel(displayedPricing[item.partNumber])} · {priceLevel.toUpperCase()}</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold">點擊可重新設定</span>
                    <button type="button" onClick={(event) => {
                      event.stopPropagation();
                      setSavedPricing((current) => {
                        const next = { ...current };
                        delete next[item.partNumber];
                        return next;
                      });
                    }} className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 font-bold text-emerald-800 transition hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-400">恢復原價</button>
                  </div>
                </div> : <div className="mt-4 flex items-center gap-2 text-sm font-bold text-blue-700"><Calculator size={16} />點擊料號，輸入用量並估算價格</div>}
              </article>
            ))}
            {!hasCriteria && responseIsCurrent && !loading && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500"><HelpCircle className="mx-auto mb-3 text-blue-600" size={30} /><div className="font-semibold text-slate-700">尚未顯示料號</div><p className="mt-2 text-sm">可以搜尋產品名稱，或從左側產品家族等任一條件開始。</p></div>}
            {hasCriteria && responseIsCurrent && !loading && (data?.displayPage?.items ?? data?.items)?.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">目前組合沒有實際料號，請移除一個已選條件後再試。</div>}
          </div>

          {hasCriteria && responseIsCurrent && data && (data.displayPage?.parts ?? data.matchedUniqueParts) > 0 && <div className="mt-5 flex items-center justify-center gap-4">
            <button aria-label="上一頁" type="button" disabled={(data.displayPage?.page ?? data.page) <= 1 || loading} onClick={() => setPage((value) => Math.max(1, value - 1))} className="rounded-xl border border-slate-300 bg-white p-2 disabled:opacity-40"><ChevronLeft size={20} /></button>
            <span className="text-sm font-semibold text-slate-700">第 {data.displayPage?.page ?? data.page} / {data.displayPage?.totalPages ?? data.totalPages} 頁</span>
            <button aria-label="下一頁" type="button" disabled={(data.displayPage?.page ?? data.page) >= (data.displayPage?.totalPages ?? data.totalPages) || loading} onClick={() => setPage((value) => value + 1)} className="rounded-xl border border-slate-300 bg-white p-2 disabled:opacity-40"><ChevronRight size={20} /></button>
          </div>}
        </section>
      </div>
      {pricingItem && <CatalogPricingDialog
        item={pricingItem}
        saved={savedPricing[pricingItem.partNumber]}
        priceLevel={priceLevel}
        onClose={() => setPricingItem(null)}
        exporting={exporting}
        onApply={async (selection) => {
          const next = { ...savedPricing };
          for (const [key, previous] of Object.entries(next)) {
            if (previous.lines.some(line => line.partNumber === selection.partNumber)) delete next[key];
          }
          next[selection.partNumber] = selection;
          setSavedPricing(next);
          setPricingItem(null);
          setExporting(true);
          setSqoStatus('正在產生示範 Excel…');
          try {
            await downloadSqo(selection);
            setSqoStatus('');
          } catch (error) {
            const reason = error instanceof Error ? error.message : '無法產生示範 Excel。';
            setSqoStatus(reason + ' 可重新套用估算價格再試一次。');
          } finally {
            setExporting(false);
          }
        }}
      />}
    </main>
  );
}
