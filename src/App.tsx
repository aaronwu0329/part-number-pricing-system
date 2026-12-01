import CatalogExplorer from './CatalogExplorer';
import { useState } from 'react';
import NoviceFinder from './NoviceFinder';

export default function App() {
  const [mode, setMode] = useState<'catalog' | 'novice'>('catalog');
  return <><nav aria-label="查詢模式" className="mx-auto flex max-w-7xl gap-2 px-4 pt-5 sm:px-6">{([['catalog', '直接查料號'], ['novice', '白話文找料號']] as const).map(([value, label]) => <button key={value} aria-pressed={mode === value} onClick={() => setMode(value)} className={`rounded-xl px-5 py-3 text-sm font-bold ${mode === value ? 'bg-blue-700 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:bg-blue-50'}`}>{label}</button>)}</nav><div hidden={mode !== 'catalog'}><CatalogExplorer /></div><div hidden={mode !== 'novice'}><NoviceFinder /></div></>;
}
