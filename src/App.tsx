import QuoteCart, { type CartEntry } from './QuoteCart';
import type { SavedCatalogPricing } from './CatalogPricingDialog';
import CatalogExplorer from './CatalogExplorer';
import { useRef, useState } from 'react';
import NoviceFinder from './NoviceFinder';

export default function App() {
  const [mode, setMode] = useState<'catalog' | 'novice'>('catalog');
  const [entries, setEntries] = useState<CartEntry[]>([]);
  const nextId = useRef(0);
  function addQuote(quote: SavedCatalogPricing) {
    const entry = { id: nextId.current++, quote, checked: true };
    setEntries(current => [...current, entry]);
  }
  return <><nav aria-label="查詢模式" className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 pt-5 sm:px-6">{([['catalog', '直接查料號'], ['novice', '白話文找料號']] as const).map(([value, label]) => <button key={value} aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-xl px-5 py-3 text-sm font-bold ${mode === value ? 'bg-blue-700 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:bg-blue-50'}`}>{label}</button>)}<QuoteCart entries={entries} setEntries={setEntries}/></nav><div hidden={mode !== 'catalog'}><CatalogExplorer onAddQuote={addQuote} /></div><div hidden={mode !== 'novice'}><NoviceFinder onAddQuote={addQuote} /></div></>;
}
