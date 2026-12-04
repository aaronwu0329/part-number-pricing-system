import { priceLevels } from './lib/priceLevels';
import { Calculator, Check, Info, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogBillingOption, CatalogItem } from './api/types';
import type { PriceLevel } from './lib/types';
import {
  billingOptionLabel,
  calculateCatalogPrice,
  priceCoverageEstimateLabel,
  pricingUnitLabel,
  type CatalogPriceCalculation
} from './lib/catalogPricing';

import { initialTerms, purchaseMonths, makeQuote, amounts, type Family, type Terms, type QuoteLine } from './lib/sqoPricing';
const roleLabels = {license:'原始買斷', renewal:'正常續約', reinstatement:'恢復維護', support:'進階支援'};
const inputStyle = 'mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2';
const money = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });

export interface SavedCatalogPricing {
  partNumber: string;
  description: string;
  quantity: number;
  chargeUnit: string;
  priceCoverage: string;
  billingOption: CatalogBillingOption | '';
  priceLevel: PriceLevel;
  calculation: CatalogPriceCalculation;
  perpetual: boolean;
  terms: Terms;
  lines: QuoteLine[];
  estimate: number;
}

interface Props {
  item: CatalogItem;
  saved?: SavedCatalogPricing;
  priceLevel: PriceLevel;
  exporting: boolean;
  onClose: () => void;
  onApply: (selection: SavedCatalogPricing) => void;
}

function tierLabel(model: string, tier: number | null): string {
  if (!model) return '固定單價';
  if (tier === null) return model;
  if (tier >= 9_999_999) return `${model} · 最高數量級距`;
  if (/granular|on demand/i.test(model)) return `${model} · ${quantityFormat.format(tier)} 起`;
  return `${model} · 至 ${quantityFormat.format(tier)}`;
}

function pricingMethodLabel(method: CatalogPriceCalculation['pricingMethod']): string {
  return ({
    linear: '固定單價 × 計費數量',
    'simple-tier': 'Granular Tier：落點級距單價 × 全部數量',
    'graduated-tier': 'Step Tier：各級距分段累加',
    'block-tier': 'Up to Tier：採用落點區塊總價'
  })[method];
}

export default function CatalogPricingDialog({ item: openingItem, saved, priceLevel: openingLevel, exporting, onClose, onApply }: Props) {
  const [priceLevel, setPriceLevel] = useState(openingLevel);
  const [pricing, setPricing] = useState<{ item: CatalogItem; family: Family | null } | null>(null);
  const [lookupError, setLookupError] = useState('');
  const initializeScenario = useRef(!saved);
  const item = pricing?.item ?? openingItem;
  const family = pricing?.family;
  const units = useMemo(() => [...new Set(item.pricingVariants.map((variant) => variant.chargeUnit))], [item]);
  const [chargeUnit, setChargeUnit] = useState(saved?.chargeUnit ?? units[0] ?? 'Not Applicable');
  const availableCoverages = useMemo(() => [...new Set(item.pricingVariants
    .filter((variant) => variant.chargeUnit === chargeUnit)
    .map((variant) => variant.priceCoverage)
    .filter(Boolean))], [chargeUnit, item]);
  const [priceCoverage, setPriceCoverage] = useState(saved?.priceCoverage ?? availableCoverages[0] ?? '');
  const [quantityInput, setQuantityInput] = useState(saved ? String(saved.quantity) : '');
  const quantity = Number(quantityInput);

  useEffect(() => {
    if (priceCoverage && !availableCoverages.includes(priceCoverage)) setPriceCoverage(availableCoverages[0] ?? '');
  }, [availableCoverages, priceCoverage]);

  const variants = useMemo(() => item.pricingVariants.filter((variant) =>
    variant.chargeUnit === chargeUnit && (!priceCoverage || variant.priceCoverage === priceCoverage)
  ), [chargeUnit, item, priceCoverage]);
  const billingOptions = useMemo(() => [...new Set(variants.flatMap((variant) => variant.billingOptions))], [variants]);
  const [billingOption, setBillingOption] = useState<CatalogBillingOption | ''>(saved?.billingOption ?? billingOptions[0] ?? '');
  useEffect(() => {
    if (billingOption && !billingOptions.includes(billingOption)) setBillingOption(billingOptions[0] ?? '');
    if (!billingOption && billingOptions.length) setBillingOption(billingOptions[0]);
  }, [billingOption, billingOptions]);

  const calculation = useMemo(() => pricing && quantity > 0 ? calculateCatalogPrice(variants, quantity, chargeUnit) : null, [chargeUnit, pricing, quantity, variants]);
  const [terms, setTerms] = useState<Terms>(saved?.terms ?? initialTerms());
  const totalMonths = purchaseMonths(terms);
  function setPeriod(months: number) {
    const years = Math.max(1, Math.ceil(months / 12));
    setTerms(old => ({ ...old, years, months: months - (years - 1) * 12 }));
  }
  const update = <K extends keyof Terms>(key: K, value: Terms[K]) => setTerms(old => ({ ...old, ...(key === 'scenario' || key === 'support' ? { partialApproved: false } : {}), [key]: value }));
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/perpetual/' + encodeURIComponent(openingItem.partNumber) + '?includeItem=1&level=' + priceLevel, {signal: controller.signal})
      .then(async response => {
        if (!response.ok) throw Error();
        return await response.json() as { item: CatalogItem; family: Family | null };
      })
      .then(result => {
        if (controller.signal.aborted) return;
        if (initializeScenario.current) {
          const member = result.family?.members.find(m => m.item.partNumber === openingItem.partNumber);
          setTerms(old => ({ ...old, scenario: initialTerms(member?.role).scenario }));
          initializeScenario.current = false;
        }
        setPricing(result);
      }).catch(() => { if (!controller.signal.aborted) setLookupError('價格讀取失敗，請切換客戶等級或重新開啟估價。'); });
    return () => controller.abort();
  }, [openingItem.partNumber, priceLevel]);
  const quote = makeQuote(item, quantity, calculation, family ?? null, terms);
  const message = lookupError || (family === undefined ? '正在讀取此等級的價格…' : quote.error);
  const activeLines = quote.error ? [] : quote.lines;
  const relatedLines = [...activeLines, ...(family?.members ?? []).filter(m => !activeLines.some(l => l.partNumber === m.item.partNumber))
    .map(({item:p}) => ({partNumber:p.partNumber,description:p.description,quantity:0,months:null,year:null,unitPrice:p.priceMin,discount:null,margin:null}))];
  const unitLabel = pricingUnitLabel(chargeUnit);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="catalog-pricing-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white/95 px-6 py-5 backdrop-blur sm:px-8">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-blue-700"><Calculator size={18} />料號計價設定</div>
            <h2 id="catalog-pricing-title" className="mt-1 text-xl font-bold text-slate-950">{item.partNumber}</h2>
            <p className="mt-1 text-xs text-slate-500">Deal Registration Code：<span className="font-mono font-semibold text-slate-700">{item.dealRegistrationCode || '-'}</span></p>
            <p className="mt-1 text-sm leading-5 text-slate-500">Product / Product Name：{item.productName || item.productTradename || '未命名產品'}</p>
            <p className="mt-1 whitespace-normal break-words text-sm leading-6 text-slate-600">Description：{item.description}</p>
          </div>
          <button type="button" aria-label="關閉計價設定" onClick={onClose} className="rounded-full p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><X size={20} /></button>
        </header>

        <div className="space-y-6 px-6 py-6 sm:px-8">
          <label className="block text-sm font-bold text-slate-800">客戶等級（價格層級）
            <select className={inputStyle} value={priceLevel} onChange={event => {
              setPricing(null);
              setLookupError('');
              setPriceLevel(event.target.value as PriceLevel);
            }}>
              {priceLevels.map(level => <option key={level.value} value={level.value}>{level.label}</option>)}
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-xs font-semibold text-slate-500">CSV 原始價格</div>
              <div className="mt-1 text-lg font-bold text-slate-900">
                {!pricing ? '—' : item.priceMin === null ? '未提供牌價' : `${item.currency} ${money.format(item.priceMin)}${item.priceMax !== null && item.priceMax !== item.priceMin ? ` ～ ${money.format(item.priceMax)}` : ''}`}
              </div>
              <div className="mt-1 text-xs text-slate-500">原始資料保留不變，共 {item.variantCount} 筆價格設定</div>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-cyan-50 p-4">
              <div className="text-xs font-semibold text-blue-700">本次估算總價</div>
              <div className="mt-1 text-2xl font-black text-blue-900">
                {message ? '—' : `${item.currency} ${money.format(quote.total)}`}
              </div>
              <div className="mt-1 text-xs text-blue-700">{!pricing ? '—' : priceCoverage ? `價格涵蓋：${priceCoverage} · ${priceCoverageEstimateLabel(priceCoverage)} ${calculation?.total == null ? '—' : money.format(calculation.total)}` : '依 CSV 所列牌價計算'}</div>
            </div>
          </div>

          <div>
            <h3 className="text-base font-bold text-slate-950">輸入客戶需要的計價數量</h3>
            <p className="mt-1 text-sm text-slate-500">欄位名稱直接使用此料號在 CSV 中的計價單位，不使用固定產品表單。</p>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {units.length > 1 && <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-800">計價單位</span>
              <select value={chargeUnit} onChange={(event) => setChargeUnit(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                {units.map((unit) => <option key={unit} value={unit}>{pricingUnitLabel(unit)}（{unit}）</option>)}
              </select>
            </label>}
            <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-800">{unitLabel}</span>
              <div className="relative">
                <input autoFocus type="number" inputMode="decimal" min="0.01" step="0.01" value={quantityInput} placeholder="例如：5" onChange={(event) => setQuantityInput(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 pr-24 text-lg font-bold outline-none placeholder:font-normal placeholder:text-slate-300 focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">{chargeUnit}</span>
              </div>
              <span className="mt-1.5 block text-xs text-slate-500">例如：需要 5 個 {unitLabel}，請輸入 5</span>
            </label>
            {availableCoverages.length > 1 && <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-800">價格涵蓋週期</span>
              <select value={priceCoverage} onChange={(event) => setPriceCoverage(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                {availableCoverages.map((coverage) => <option key={coverage} value={coverage}>{coverage}</option>)}
              </select>
            </label>}
            {billingOptions.length > 0 && <label className="block">
              <span className="mb-2 block text-sm font-bold text-slate-800">付款方式（不改變 CSV 牌價）</span>
              <select value={billingOption} onChange={(event) => setBillingOption(event.target.value as CatalogBillingOption)} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-3 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                {billingOptions.map((option) => <option key={option} value={option}>{billingOptionLabel(option)}</option>)}
              </select>
              <span className="mt-1.5 block text-xs font-semibold leading-5 text-amber-700">CSV 只有可用付款方式的 Y/N 旗標，沒有分開的月繳／年繳價格；此選項只記錄付款安排。</span>
            </label>}
          </div>

          <div className="grid gap-4 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
            {family && <label>購買情境<select className={inputStyle} value={terms.scenario} onChange={e => update('scenario', e.target.value as Terms['scenario'])}>
              <option value="license">首次買斷</option><option value="renewal">正常續約</option><option value="reinstatement">維護中斷恢復</option>
            </select></label>}
            <div><label htmlFor="sqo-purchase-months">購買月數</label>
              <div className="relative mt-1">
                <input id="sqo-purchase-months" type="number" inputMode="numeric" min="1" max={986*12} step="1"
                  value={totalMonths || ''} onChange={e => setPeriod(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-14" />
                <div className="absolute inset-y-px right-px flex w-11 items-center justify-center rounded-r-xl border-l border-slate-200 text-slate-600 focus-within:ring-2 focus-within:ring-blue-500">
                  <span aria-hidden="true">▾</span>
                  <select aria-label="從清單選擇月數" value={totalMonths >= 1 && totalMonths <= 60 ? totalMonths : ''} onChange={e => setPeriod(Number(e.target.value))}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
                    <option value="" disabled>選擇月數</option>
                    {Array.from({length:60}, (_, i) => i+1).map(m => <option key={m} value={m}>{m} 個月{m % 12 === 0 ? `（${m / 12} 年）` : ''}</option>)}
                  </select>
                </div>
              </div>
            </div>
            {terms.scenario !== 'reinstatement' && terms.months < 12 && (family || priceCoverage.toLowerCase() === 'year') && <label><input type="checkbox" checked={terms.partialApproved} onChange={e => update('partialApproved', e.target.checked)}/> 已確認本案末年度維護／服務可按月比例計價。首購授權收全額。</label>}
            {family && terms.scenario === 'reinstatement' && <p className="text-xs text-slate-600">首 12 個月依恢復維護單價按月估算，之後的月份依正常續約單價估算。</p>}
            {family?.members.some(m=>m.role==='support') && <label><input type="checkbox" checked={terms.support} onChange={e=>update('support',e.target.checked)}/> 加購 Advanced Support</label>}
            {family?.warning && <p className="text-amber-800">{family.warning}</p>}
          </div>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <label>客戶折扣（%）<input className={inputStyle} type="number" min="0" max="100" step="any" value={terms.discount} onChange={e => update('discount', e.target.value)}/></label>
            <label>BP 毛利率（%）<input className={inputStyle} type="number" min="0" max="100" step="any" value={terms.margin} onChange={e => update('margin', e.target.value)}/></label>
          </div>
          {family && <div className="overflow-x-auto rounded-xl border p-3 text-sm">
            <h3 className="mb-2 font-bold">Parts related to {item.partNumber}</h3>
            <table className="w-full text-left"><thead><tr>{['料號／說明','月數','數量','牌價小計'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead>
            <tbody>{relatedLines.map((l,i)=><tr key={i} className="border-t"><td className="p-2"><b>{l.partNumber}</b> <span className="text-xs text-slate-500">{roleLabels[family.members.find(m=>m.item.partNumber===l.partNumber)!.role]}</span><div>{l.description}</div></td><td>{l.months ?? '—'}</td><td>{l.quantity}</td><td>{money.format(amounts(l).list)}</td></tr>)}</tbody></table>
          </div>}
          {message ? <p role="status" className="text-sm text-amber-800">{message}</p> : <p className="text-sm font-semibold">牌價 {money.format(quote.list)} · 客戶價 {quote.eu === null ? '待填折扣' : money.format(quote.eu)} · BP 價 {quote.bp === null ? '待填折扣及毛利率' : money.format(quote.bp)}（{item.currency}）</p>}
          {!family && calculation && <div className="overflow-hidden rounded-2xl border border-slate-200">
            <div className="grid gap-px bg-slate-200 sm:grid-cols-2">
              <div className="bg-white p-4"><div className="text-xs text-slate-500">套用價格級距</div><div className="mt-1 font-bold text-slate-900">{tierLabel(calculation.selectedVariant.tierModel, calculation.selectedVariant.quantityTier)}</div></div>
              <div className="bg-white p-4"><div className="text-xs text-slate-500">此級距原始單價</div><div className="mt-1 font-bold text-slate-900">{calculation.unitPrice === null ? '未提供' : `${calculation.selectedVariant.currency} ${money.format(calculation.unitPrice)}`}</div></div>
              <div className="bg-white p-4"><div className="text-xs text-slate-500">計費數量</div><div className="mt-1 font-bold text-slate-900">{quantityFormat.format(calculation.billingBlocks)} 個計價單位</div></div>
              <div className="bg-white p-4"><div className="text-xs text-slate-500">最低訂購量</div><div className="mt-1 font-bold text-slate-900">{calculation.selectedVariant.minimumOrderQuantity ? quantityFormat.format(calculation.selectedVariant.minimumOrderQuantity) : 'CSV 未限制'}</div></div>
            </div>
            <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-700">計算方式：{pricingMethodLabel(calculation.pricingMethod)}{calculation.pricingMethod === 'graduated-tier' ? `（共 ${calculation.tierBreakdown.length} 段）` : ''}</div>
          </div>}

          <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900"><Info className="mt-0.5 shrink-0" size={16} /><span>上方金額依 CSV 的價格涵蓋週期顯示：Month 是每月、Year 是每年。付款方式不代表另一套單價；稅金、折扣、合約期間與特殊商務條款仍需以 IBM 正式報價為準。</span></div>
        </div>

        <footer className="sticky bottom-0 flex justify-end gap-3 border-t border-slate-200 bg-white/95 px-6 py-4 backdrop-blur sm:px-8">
          <button type="button" onClick={onClose} className="rounded-xl border border-slate-300 px-5 py-2.5 font-semibold text-slate-700 hover:bg-slate-50">取消</button>
          <button type="button" disabled={exporting || !!message || !calculation} onClick={() => calculation && onApply({ partNumber: item.partNumber, description: item.description || item.productName, quantity, chargeUnit, priceCoverage, billingOption, priceLevel, calculation, perpetual: !!family, terms, lines: quote.lines, estimate: quote.total })} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-2.5 font-bold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"><Check size={18} />套用估算價格</button>
        </footer>
      </section>
    </div>
  );
}
