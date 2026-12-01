import { products } from '../src/noviceIntent';
import { aiFields, emptyDraft, type AiDraft } from '../src/api/aiDraft';
import type { InstanaPriceRow } from '../src/lib/types';
import { searchCatalog } from './catalogSearch';
import { getNoviceProducts } from './noviceAvailability';
import { productKey } from '../src/lib/productLookup';

const modelCache = new WeakMap<InstanaPriceRow[],Map<string,InstanaPriceRow[]>>();
export function modelRows(rows:InstanaPriceRow[],term:string) {
  const key=productKey(term);
  if(!key) return rows;
  let cache=modelCache.get(rows);
  if(!cache){ cache=new Map();modelCache.set(rows,cache); }
  const existing=cache.get(key);
  if(existing)return existing;
  const subset=rows.filter(row=>productKey(row.product_name??'').includes(key));
  if(cache.size>=32)cache.delete(cache.keys().next().value!);
  cache.set(key,subset);
  return subset;
}
let activeRequests=0;
export async function interpretNeed(rows:InstanaPriceRow[],input:{message?:unknown;previous?:Partial<AiDraft>}) {
  if(typeof input?.message!=='string'||!input.message.trim()||input.message.length>1500)throw new Error('請輸入 1 到 1500 字的需求。');
  if(activeRequests>=3) throw new Error('本機 AI 正在處理另一個需求，請稍後重試。');
  activeRequests++;
  try {
    const facets=searchCatalog(rows,{}).facets;
    const options=Object.fromEntries(aiFields.slice(2).map(k=>[k,facets[k as keyof typeof facets].map(x=>x.value)]));
    const previous={...emptyDraft};
    for(const k of aiFields){const v=input.previous?.[k];if(typeof v==='string')previous[k]=v.trim().slice(0,150);}
    const properties=Object.fromEntries(aiFields.map(k=>[k,{type:'string',...(options[k]?{enum:['',...options[k]]}:{})}]));
    const reply=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),body:JSON.stringify({
      model:'qwen3:8b',stream:false,think:false,options:{temperature:0,num_predict:320},
      format:{type:'object',properties:{...properties,question:{type:'string'}},required:[...aiFields,'question'],additionalProperties:false},
      messages:[{role:'system',content:'Interpret ambiguous descriptions of business needs and colloquial Chinese. Infer a catalog product when distinguishing evidence supports it (e.g. statistical analysis of survey responses suggests SPSS). A broad need such as data analysis or a server alone is ambiguous: leave product empty and return one short Traditional Chinese clarifying question in question. Otherwise question is empty. Extract the final IBM software requirements as JSON. Apply the new message to previous confirmed fields. Keep unchanged fields for corrections; reset for a fresh unrelated request. Unknown or explicitly cleared fields are empty strings. Never guess deployment, edition or purchase type. product is the requested product or brand, model is a narrower model keyword. Red Hat alone: product Red Hat, model empty. Buying OpenShift: product Red Hat, model OpenShift, environment empty. Buying RHEL: product Red Hat, model RHEL. Db2 installed on OpenShift: product Db2, model empty, environment 容器／OpenShift. Changing from OpenShift to RHEL under Red Hat changes only model. Do not infer OpenShift from containers unless explicitly named. For survey statistics and regression, fill product SPSS as a candidate and let the user confirm. Prefer these exact product keywords whenever applicable: '+products.join(', ')+'. Allowed choices: '+JSON.stringify(options)},
        {role:'user',content:JSON.stringify({previous,message:input.message})}]
    })});
    if(!reply.ok)throw new Error('本機模型無法使用，請重試或使用原本的白話文查詢。');
    const raw=JSON.parse((await reply.json()).message.content);
    const draft={...emptyDraft};const warnings:string[]=[];
    for(const k of aiFields){
      const v=typeof raw[k]==='string'?raw[k].trim().slice(0,150):'';
      if(!v)continue;
      if(k==='product'){
        const name=getNoviceProducts(rows).find(n=>productKey(n)===productKey(v));
        if(name)draft.product=name;else warnings.push('請確認產品名稱：'+v);
      }else if(k==='model'){
        if(modelRows(rows,v).length)draft.model=v;else warnings.push('目錄沒有對應的型號：'+v);
      }else if(options[k].includes(v))draft[k]=v;
    }
    return {draft,options,warnings,question: typeof raw.question==='string' ? raw.question.slice(0,160) : ''};
  }finally{activeRequests--;}
}
