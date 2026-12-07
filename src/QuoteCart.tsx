import { FileDown, ShoppingCart, Trash2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { SavedCatalogPricing } from './CatalogPricingDialog';
import { priceLevels } from './lib/priceLevels';
import { purchaseMonths } from './lib/sqoPricing';
import { downloadSqo } from './lib/sqoWorkbook';

export type CartEntry = { id: number; quote: SavedCatalogPricing; checked: boolean };
const format = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const scenarios = { license: '首次買斷', renewal: '正常續約', reinstatement: '恢復維護' };
type Props = {
  entries: CartEntry[];
  setEntries: React.Dispatch<React.SetStateAction<CartEntry[]>>;
};

export default function QuoteCart({ entries, setEntries }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = entries.filter(entry => entry.checked);
  const currencies = new Set(selected.map(({quote}) => quote.calculation.selectedVariant.currency));
  const rows = selected.reduce((n, {quote}) => n + quote.lines.length, 0);
  const total = selected.reduce((n, {quote}) => n + quote.estimate, 0);
  const problem = currencies.size > 1 ? '每份示範報價 使用一種幣別，請勾選相同幣別的項目。'
    : rows > 986 ? '已超過每份示範報價 的 986 列上限，請分批勾選。' : '';

  async function confirm() {
    if (busy || !selected.length || problem) return;
    setBusy(true);
    setError('');
    try {
      await downloadSqo(selected.map(entry => entry.quote));
      const exported = new Set(selected.map(entry => entry.id));
      setEntries(current => current.filter(entry => !exported.has(entry.id)));
      dialog.current?.close();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '下載失敗，請再試一次。');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" onClick={() => { setError(''); dialog.current?.showModal(); }}
      className="ml-auto inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 font-bold text-blue-800 shadow-sm hover:bg-blue-100">
      <ShoppingCart size={19}/>報價清單<span className="rounded-full bg-blue-700 px-2 text-sm text-white">{entries.length}</span>
    </button>
    <dialog ref={dialog} aria-labelledby="quote-cart-title" onCancel={event => { if (busy) event.preventDefault(); }}
      className="m-auto max-h-[90vh] w-[min(94vw,42rem)] overflow-auto rounded-3xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4">
        <h2 id="quote-cart-title" className="flex items-center gap-2 text-xl font-bold"><ShoppingCart className="text-blue-700"/>報價清單</h2>
        <button type="button" disabled={busy || entries.length === 0}
          onClick={() => { setEntries([]); setError(''); }}
          className="ml-auto mr-2 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">
          <Trash2 size={16}/>清空清單
        </button>
        <button aria-label="關閉報價清單" disabled={busy} onClick={() => dialog.current?.close()} className="rounded-full p-2 hover:bg-slate-100"><X size={20}/></button>
      </header>
      <div className="space-y-3 px-6 py-5">
        {!entries.length && <p className="rounded-xl bg-slate-50 p-5 text-slate-600">清單是空的。選好料號並估價後，按「加入報價清單」。</p>}
        {entries.map(({id, quote, checked}) => <div key={id} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-4">
          <input type="checkbox" aria-label={'選取 ' + quote.partNumber} className="mt-1.5 size-4 accent-blue-700" checked={checked} disabled={busy}
            onChange={() => { setError(''); setEntries(current => current.map(entry => entry.id === id ? {...entry, checked: !entry.checked} : entry)); }}/>
          <div className="min-w-0 flex-1"><strong className="text-blue-800">{quote.partNumber}</strong><p className="break-words text-sm">{quote.description}</p>
            <p className="mt-2 text-sm text-slate-600">{priceLevels.find(level => level.value === quote.priceLevel)?.label} · {quote.quantity} {quote.chargeUnit} · {purchaseMonths(quote.terms)} 個月{quote.perpetual && ' · ' + scenarios[quote.terms.scenario]}{quote.terms.support && ' · 進階支援'}</p>
            <p className="mt-1 font-bold">{quote.lines.some(line => line.unitPrice !== null) ? quote.calculation.selectedVariant.currency + ' ' + format.format(quote.estimate) : '金額留白'}</p>
          </div>
          <button disabled={busy} aria-label={'移除 ' + quote.partNumber} onClick={() => { setError(''); setEntries(current => current.filter(entry => entry.id !== id)); }} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"><Trash2 size={17}/></button>
        </div>)}
      </div>
      <footer className="sticky bottom-0 space-y-3 border-t bg-white px-6 py-4">
        {(error || problem) && <p role="alert" className="text-sm text-red-700">{error || problem}</p>}
        <div className="flex flex-wrap items-center justify-between gap-3"><div className="text-sm text-slate-600">已選 {selected.length} 項 · {rows} 列明細
          {currencies.size === 1 && selected.some(({quote}) => quote.lines.some(line => line.unitPrice !== null)) && <strong className="block text-lg text-slate-900">{[...currencies][0]} {format.format(total)}</strong>}</div>
          <button onClick={confirm} disabled={busy || !selected.length || !!problem} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 font-bold text-white shadow-sm hover:bg-blue-800 disabled:opacity-40"><FileDown size={18}/>{busy ? '正在產生…' : '確認並下載 Excel'}</button>
        </div>
      </footer>
    </dialog>
  </>;
}
