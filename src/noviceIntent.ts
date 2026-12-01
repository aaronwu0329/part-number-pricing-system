export const products = ['Red Hat', 'SPSS', 'Instana', 'Db2', 'MQ', 'WebSphere', 'Informix', 'Guardium', 'QRadar', 'Verify', 'Aspera', 'CPLEX', 'Terraform', 'Vault', 'watsonx.ai', 'watsonx.data', 'watsonx.governance', 'watsonx Orchestrate', 'IBM Bob'];
export interface NoviceIntent { product: string; deployment: string; purchase: string; edition: string; platform: string; hardware: string }
export const emptyIntent: NoviceIntent = { product: '', deployment: '', purchase: '', edition: '', platform: '', hardware: '' };
export const noviceOptions = {
  product: products, deployment: ['SaaS', '地端'], purchase: ['訂閱', '買斷', '續約', '升級'],
  edition: ['Essentials', 'Standard', 'Advanced', 'Enterprise'], platform: ['x86', 'Windows', 'OpenShift', 'Linux on IBM Z']
};
export type NoviceField = keyof typeof noviceOptions;
export interface NoviceAvailability { counts: Record<NoviceField, Record<string, number>>; total: number }
const replacementPatterns: Record<NoviceField, RegExp> = {
  product: new RegExp(`(?<![a-z])(?:${products.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|')})(?![a-z])`, 'gi'),
  deployment: /地端|自建|自己的?伺服器|自行管理|self.hosted|on.prem|雲端代管|SaaS|公有雲服務/gi,
  purchase: /買斷|永久授權|訂閱|subscription|續約|續維護|renewal|升級|upgrade/gi,
  edition: /essentials|入門版|standard|標準版|enterprise|企業版|advanced|進階版/gi,
  platform: /Linux on (?:IBM )?Z|大型主機|x86|OpenShift|Windows/gi
};
export function replaceNoviceText(text: string, key: NoviceField, value: string, productNames: string[] = products): string {
  const cleanSeparators = (value: string) => value
    .replace(/([，,])(?:\s*[，,])+/g, '$1')
    .replace(/^[\s，,]+|[\s，,]+$/g, '');
  text = text.replace(/\bred[ -]*hat\b/gi, 'Red Hat');
  let found = false;
  const protectedNames: string[] = [];
  const source = key === 'product' ? text : text.replace(productPattern(productNames), name => {
    protectedNames.push(name);
    return `\uE000${protectedNames.length - 1}\uE001`;
  });
  const next = source.replace(key === 'product' ? productPattern(productNames) : replacementPatterns[key], () => {
    const replacement = found ? '' : value;
    found = true;
    return replacement;
  });
  const cleaned = cleanSeparators(next);
  return cleanSeparators(found || !value ? cleaned : `${cleaned}${cleaned ? '，' : ''}${value}`)
    .replace(/\uE000(\d+)\uE001/g, (_, index) => protectedNames[Number(index)]);
}
const choose = (text: string, rules: [RegExp, string][]) => {
  const matches = rules.filter(([pattern]) => pattern.test(text));
  return matches.length === 1 ? matches[0][1] : '';
};
function productPattern(names: string[]) {
  return new RegExp(`(?<![a-z0-9])(?:${[...names].sort((a,b)=>b.length-a.length).map(p=>p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![a-z0-9])`, 'gi');
}
export function parseNoviceIntent(text: string, productNames: string[] = products): NoviceIntent {
  text = text.replace(/\bred[ -]*hat\b/gi, 'Red Hat');
  const names = new Map(productNames.map(name => [name.toLowerCase(), name]));
  const matched = [...new Set((text.match(productPattern(productNames)) ?? []).map(name => productNames.includes(name) ? name : names.get(name.toLowerCase())!))];
  {
    const fragment = text.replace(/^(?:客戶|客户)?\s*(?:想要買|想買|要買|想要|需要|購買|查詢)\s*/u, '').trim().toLowerCase();
    if (fragment.length >= 3) {
      const candidates = productNames.filter(name => name.toLowerCase().includes(fragment));
      if (candidates.length === 1) matched.splice(0, matched.length, candidates[0]);
    }
  }
  const conditionText = matched.length === 1 ? text.replace(productPattern([matched[0]]), ' ') : text;
  return {
    product: matched.length === 1 ? matched[0] : '',
    deployment: choose(conditionText, [[/地端|自建|自己的?伺服器|自行管理|self.hosted|on.prem/i, '地端'], [/雲端代管|SaaS|公有雲服務/i, 'SaaS']]),
    purchase: choose(conditionText, [[/買斷|永久授權/i, '買斷'], [/訂閱|subscription/i, '訂閱'], [/續約|續維護|renewal/i, '續約'], [/升級|upgrade/i, '升級']]),
    edition: choose(conditionText, [[/essentials|入門版/i, 'Essentials'], [/standard|標準版/i, 'Standard'], [/enterprise|企業版/i, 'Enterprise'], [/advanced|進階版/i, 'Advanced']]),
    platform: choose(conditionText, [[/Linux on (?:IBM )?Z|大型主機/i, 'Linux on IBM Z'], [/x86/i, 'x86'], [/OpenShift/i, 'OpenShift'], [/Windows/i, 'Windows']]),
    hardware: (text.match(/(?:\d+\s*(?:台\s*)?(?:VM|虛擬機|實體機|伺服器|裸機|worker(?:\s*node)?|核心|cores?|vCPU|GB|TB)|(?:VM|vCPU|RAM)\s*\d+)/gi) ?? []).join('、')
  };
}
export function missingNoviceFields(intent: NoviceIntent) {
  return [!intent.product && '客戶要買的產品', !intent.deployment && '由誰管理系統', !intent.purchase && '這次的購買方式'].filter(Boolean) as string[];
}
export function noviceQuery(intent: NoviceIntent) {
  return [intent.product, intent.deployment, intent.purchase, intent.edition, intent.platform].filter(Boolean).join(' ');
}
