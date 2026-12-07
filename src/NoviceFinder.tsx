import {emptyDraft, type AiDraft} from './api/aiDraft';
import { useEffect, useRef, useState } from 'react';
import { MessageSquareText, RotateCcw, CircleHelp } from 'lucide-react';
import CatalogExplorer from './CatalogExplorer';
import { emptyIntent, missingNoviceFields, noviceQuery, parseNoviceIntent, products, replaceNoviceText, type NoviceIntent, type NoviceAvailability, type NoviceField } from './noviceIntent';

const examples = ['客戶要買 Demo Cloud，使用訂閱授權', '客戶要買 Demo Queue，永久授權給兩位使用者'];
const fields: { key: NoviceField; label: string; help: string; options: [string, string][] }[] = [
  { key: 'product', label: '客戶要買什麼產品？', help: '不確定產品時，先向客戶確認名稱。一次處理一項產品。', options: products.map(p => [p, p]) },
  { key: 'deployment', label: '系統由誰管理？', help: '租用雲端主機自行安裝，也屬於自行管理。', options: [['SaaS', '交給原廠代管（SaaS）'], ['地端', '客戶自行安裝及管理']] },
  { key: 'purchase', label: '這次想怎麼買？', help: '新客戶請先確認買斷或訂閱；續約、升級需要既有授權資料。', options: [['訂閱', '定期付費使用（訂閱）'], ['買斷', '購買永久使用權（買斷）'], ['續約', '延續既有維護（續約）'], ['升級', '升級既有授權']] },
  { key: 'edition', label: '需要哪個版本？', help: '沒說清楚就保留待確認，不替客戶猜版本。', options: ['Essentials', 'Standard', 'Advanced', 'Enterprise'].map(p => [p, p]) },
  { key: 'platform', label: '安裝在什麼環境？', help: '硬體型號、CPU 和虛擬化方式可以填在下方。', options: ['x86', 'Windows', 'OpenShift', 'Linux on IBM Z'].map(p => [p, p]) }
];

import type { SavedCatalogPricing } from './CatalogPricingDialog';

export default function NoviceFinder({ onAddQuote }: { onAddQuote: (quote: SavedCatalogPricing) => void }) {
  const [pending,setPending] = useState<{text:string;previous:AiDraft}|null>(null);
  const [aiStatus,setAiStatus] = useState('');
  const [aiDraft,setAiDraft] = useState<AiDraft|null>(null);
  const lastDraft=useRef<AiDraft>({...emptyDraft});
  const revision=useRef(0);
  const [productNames, setProductNames] = useState(products);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/novice-products', {signal:controller.signal}).then(response => {
      if (!response.ok) throw new Error('產品清單載入失敗');
      return response.json();
    }).then((names: string[]) => setProductNames(names)).catch(error => {
      if (error.name !== 'AbortError') setOptionError('產品清單載入失敗，請重新整理。');
    });
    return () => controller.abort();
  }, []);
  const [text, setText] = useState('');
  const [intent, setIntent] = useState<NoviceIntent>({ ...emptyIntent });
  const [manual, setManual] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [availability, setAvailability] = useState<{ key: string; data: NoviceAvailability } | null>(null);
  const [optionError, setOptionError] = useState('');
  const aiFilters = Object.fromEntries(Object.entries({
    deploymentModel:intent.deployment==='地端'?'地端／自行管理':intent.deployment==='SaaS'?'雲端／SaaS':'',
    purchaseCategory:({買斷:'買斷',訂閱:'授權訂閱',續約:'續約／維護續約',升級:'升級／轉換既有授權'} as Record<string,string>)[intent.purchase],
    environment:({OpenShift:'容器／OpenShift',Windows:'Windows／x86','Linux on IBM Z':'IBM Z／LinuxONE／大型主機',x86:'Distributed／一般伺服器'} as Record<string,string>)[intent.platform] || (manual.includes('platform')?'':aiDraft?.environment),
    productEdition:intent.edition
  }).filter(([,v])=>v));
  const optionKey = JSON.stringify({ product: intent.product, deployment: intent.deployment, purchase: intent.purchase, edition: intent.edition, platform: intent.platform, ...(aiDraft ? {aiScope:{model:aiDraft.model,filters:aiFilters}} : {}) });
  const ready = availability?.key === optionKey && !optionError;
  useEffect(() => {
    const controller = new AbortController();
    setOptionError('');
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/novice-options', { method: 'POST', headers: { 'content-type': 'application/json' }, body: optionKey, signal: controller.signal });
        if (!response.ok) throw new Error('選項檢查失敗，請稍後重試或修改條件。');
        const data = await response.json() as NoviceAvailability;
        if (!controller.signal.aborted) setAvailability({ key: optionKey, data });
      } catch (error) {
        if (!controller.signal.aborted) setOptionError(error instanceof Error ? error.message : '選項檢查失敗');
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [optionKey]);
  const noMatch = ready && availability?.data.total === 0;
  const missing = missingNoviceFields(intent);
  const result = confirmed && intent.product && ready && !noMatch ? noviceQuery(intent) : '';
  useEffect(()=>{
    if(!pending)return;
    const id=revision.current, controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try {
        const response=await fetch('/api/novice-ai',{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,body:JSON.stringify({message:pending.text,previous:pending.previous})});
        if(!response.ok)throw Error();
        const {draft,question,warnings}=await response.json() as {draft:AiDraft;question:string;warnings:string[]};
        if(controller.signal.aborted||id!==revision.current)return;
        setAiDraft(draft);lastDraft.current=draft;
        setIntent(current=>({...current,product:draft.product,
          platform:draft.environment.includes('OpenShift')?'OpenShift':draft.environment.includes('Windows')?'Windows':draft.environment.includes('LinuxONE')?'Linux on IBM Z':current.platform==='OpenShift'?'':current.platform,
          deployment:draft.deploymentModel.startsWith('地端')?'地端':draft.deploymentModel.includes('SaaS')?'SaaS':'',
          purchase:({買斷:'買斷',授權訂閱:'訂閱','續約／維護續約':'續約','升級／轉換既有授權':'升級'} as Record<string,string>)[draft.purchaseCategory]??'',
          edition:draft.productEdition}));
        setAiStatus(question || warnings.join('。') || (draft.product?'已依描述帶入候選條件，請確認。':'想解決什麼問題？可以補充用途或產品名稱。'));
      } catch {if(!controller.signal.aborted && id===revision.current)setAiStatus('本機 AI 暫時無法判讀，可繼續使用選單。');}
      finally {if(!controller.signal.aborted && id===revision.current)setPending(null);}
    },850);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[pending]);
  const updateText = (value:string)=>{
    revision.current++;setConfirmed(false);setText(value);setManual([]);setAiDraft(null);
    const parsed=parseNoviceIntent(value,productNames);setIntent(parsed);
    const simple=value.trim().replace(/^(?:客戶)?(?:想買|要買|需要|購買)\s*/,'').replace(/\s/g,'').toLowerCase();
    const natural=/[\u3400-\u9fff]/.test(value) || /\s/.test(value.trim());
    const clearRequirements=!!parsed.product && !!parsed.deployment && !!parsed.purchase && !/改成|改為|改用|其他照舊|不確定|不知道|OpenShift|RHEL/i.test(value);
    const assist=!clearRequirements && value.trim().length>=3 && (!parsed.product || natural && simple!==parsed.product.replace(/\s/g,'').toLowerCase());
    if(!value.trim())lastDraft.current={...emptyDraft};
    const correction=/改成|改為|改用|其他照舊|剛才|前面|換成|其餘|更正/.test(value);
    const previous=correction ? lastDraft.current : emptyDraft;
    setPending(assist?{text:value,previous}:null);
    setAiStatus(assist?'正在理解需求…':'');
    if(!assist && parsed.product)lastDraft.current={...emptyDraft,product:parsed.product};
  };
  const update = (key: keyof NoviceIntent, value: string) => {
    if (key !== 'hardware' && value && (!ready || !availability?.data.counts[key][value])) return;
    revision.current++;setPending(null);setAiStatus('');setConfirmed(false);
    if(key!=='hardware'){
      const map={product:'product',edition:'productEdition',deployment:'deploymentModel',purchase:'purchaseCategory',platform:'environment'} as const;
      const translated:Record<string,string>={'地端':'地端／自行管理','SaaS':'雲端／SaaS','訂閱':'授權訂閱','續約':'續約／維護續約','升級':'升級／轉換既有授權','OpenShift':'容器／OpenShift'};
      lastDraft.current={...lastDraft.current,[map[key]]:translated[value]??value};
    }
    if(key==='product'){setAiDraft(null);lastDraft.current={...emptyDraft,product:value};}
    setIntent(current => ({ ...current, [key]: value }));
    if (key !== 'hardware') setText(current => replaceNoviceText(current, key, value, productNames));
    setManual(current => [...current, key]);
  };
  return <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
    <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-700 px-6 py-7 text-white shadow-xl sm:px-9">
      <div className="flex items-center gap-2 text-sm font-semibold text-blue-200"><MessageSquareText size={18} />白話文找料號 · 試用版</div>
      <h1 className="mt-2 text-2xl font-bold">把客戶的需求說出來，我們一起找料號</h1>
      <p className="mt-2 text-sm leading-6 text-blue-100">先描述要買什麼、怎麼使用與硬體規格，再確認選單中的條件。不知道的地方可以留待確認。</p>
    </section>
    <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.15fr]">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold">先說說客戶的需求</h2>
        <label htmlFor="customer-need" className="mt-4 block text-sm font-semibold">客戶想買什麼？手上有什麼設備？</label>
        <textarea id="customer-need" value={text} onChange={e => updateText(e.target.value)} rows={6} placeholder="例如：客戶要買 Demo Queue，想要續約。" className="mt-2 w-full rounded-xl border border-slate-300 p-3 leading-7 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
        <p className="mt-2 text-sm text-slate-500">打字會帶入選單，改選也會更新這段文字。重新改寫需求會重新辨識所有條件。</p>
        {aiStatus && <p role="status" className="mt-2 text-sm text-blue-800">{aiStatus}</p>}
        {aiDraft?.model && <p className="mt-1 text-sm">型號關鍵字：{aiDraft.model} <button onClick={()=>{setAiDraft({...aiDraft,model:''});lastDraft.current={...lastDraft.current,model:''};setConfirmed(false);}}>清除型號</button></p>}
        <div className="mt-5 text-sm font-semibold text-slate-700">試試這些例子</div>
        <div className="mt-2 space-y-2">{examples.map(example => <button key={example} onClick={() => updateText(example)} className="w-full rounded-xl border border-blue-100 bg-blue-50 p-3 text-left text-sm leading-6 text-blue-800 hover:bg-blue-100">{example}</button>)}</div>
        <label htmlFor="hardware" className="mt-5 block text-sm font-semibold">硬體與使用規模</label>
        <textarea id="hardware" rows={3} value={intent.hardware} onChange={e => update('hardware', e.target.value)} placeholder="例如：2 台伺服器、每台 16 核心、18 台 VM、CPU 型號…" className="mt-2 w-full rounded-xl border border-slate-300 p-3 focus:outline-blue-500" />
        <p className="mt-2 text-sm leading-6 text-slate-500">規格先作為需求紀錄。實體核心、vCPU、VM 數不一定等於授權數量，須依產品計價單位確認。</p>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold">確認我們理解的條件</h2>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">{fields.map(field => <div key={field.key}>
          <label htmlFor={`novice-${field.key}`} className="block text-sm font-bold">{field.label}</label>
          <select id={`novice-${field.key}`} aria-busy={!ready} value={intent[field.key]} onChange={e => update(field.key, e.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm focus:outline-blue-500">
            <option value="">還不確定，先問客戶</option>{(field.key === 'product' ? productNames.map(name => [name, name]) : field.options).map(([value, label]) => {
              const count = ready ? availability?.data.counts[field.key][value] ?? 0 : 0;
              return <option key={value} value={value} disabled={!ready || count === 0}>{label}{ready ? count ? `（${count} 個料號）` : '（無對應料號）' : '（檢查中）'}</option>;
            })}
          </select>
          <p className={`mt-1 text-sm ${intent[field.key] ? 'text-blue-700' : 'text-slate-500'}`}>{manual.includes(field.key) ? '已手動確認' : intent[field.key] ? '已從文字帶入，請確認' : '待確認'}</p>
          <p className="mt-1 text-sm leading-6 text-slate-500">{field.help}</p>
          {ready && intent[field.key] && !availability?.data.counts[field.key][intent[field.key]] && <p className="mt-1 text-sm text-amber-700">目前組合不支援此選項，請改選或清除此條件。</p>}
        </div>)}</div>
        <p role="status" className="mt-4 text-sm text-blue-800">{optionError || (!ready ? '正在依實際料號檢查選項…' : noMatch ? '這組條件沒有對應料號。請改選可用選項，或將某個條件改成「還不確定」。' : '無對應料號的選項已停用；每個選單都會依其他條件連動。')}</p>
        <div role="status" className="mt-5 rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-700"><div className="flex items-center gap-2 font-bold"><CircleHelp size={17} />確認後查看候選料號</div>{!intent.product ? '先選擇產品，再按確認顯示候選料號。其他條件可以稍後補充。' : missing.length ? `可先按確認查看候選料號。待確認：${missing.join('、')}；不必全部填完。` : '請按確認顯示候選料號；修改條件後需要再次確認。'}</div>
        <div className="mt-4 flex items-center gap-3">
          <button disabled={!!pending || !intent.product || !ready || noMatch} onClick={() => setConfirmed(true)} className="rounded-xl bg-blue-700 px-3 py-3 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 sm:px-5">確認，顯示候選料號</button>
          <button onClick={() => updateText('')} className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-slate-600 sm:px-4"><RotateCcw size={16} />重新開始</button>
        </div>
      </section>
    </div>
    {result && <section className="mt-6" aria-label="白話文查詢結果"><div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900"><strong>候選條件：{result}</strong><p>以下來自目前網站的 CSV 目錄，並非已確認的下單清單。請核對版本、平台、計價單位及購買資格；自動更新尚未恢復，價格與供應狀態需再次確認。</p>{intent.hardware && <p>客戶規格紀錄：{intent.hardware}（尚未換算授權數量）</p>}</div><CatalogExplorer onAddQuote={onAddQuote} key={result+JSON.stringify(aiDraft)} initialQuery={aiDraft ? intent.product : result} aiModel={aiDraft?.model} initialFilters={aiDraft ? aiFilters : undefined} embedded /></section>}
  </main>;
}
