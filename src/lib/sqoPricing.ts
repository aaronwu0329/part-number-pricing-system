import type { CatalogItem } from '../api/types';
import { calculateCatalogPrice, type CatalogPriceCalculation } from './catalogPricing';

export type Role = 'license' | 'renewal' | 'reinstatement' | 'support';
export type Family = { members: { role: Role; annual: boolean; item: CatalogItem }[]; warning: string };
export type Terms = {
  scenario: Exclude<Role, 'support'>; years: number; months: number;
  support: boolean;
  partialApproved: boolean; discount: string; margin: string;
};
export function initialTerms(role?: Role): Terms {
  return { scenario: role === 'renewal' || role === 'reinstatement' ? role : 'license', years: 1, months: 12,
    support: false, partialApproved: false, discount: '', margin: '' };
}
export function purchaseMonths(terms: Terms) {
  return (terms.years - 1) * 12 + terms.months;
}
export interface QuoteLine {
  partNumber: string; description: string; quantity: number; unitPrice: number | null;
  basis?: 'monthly' | 'fixed';
  year: number | null; months: number | null; discount: number | null; margin: number | null;
}
const round = (n: number, scale = 100) => Math.round((n + Number.EPSILON) * scale) / scale;
export function amounts(line: QuoteLine) {
  const unit = line.unitPrice ?? 0;
  const prorated = line.basis || line.months === null ? unit : round(unit * round(line.months / 12, 1e5));
  const eu = line.discount === null ? null : round(prorated * (1 - line.discount));
  const bp = eu === null || line.margin === null ? null : round(eu * (1 - line.margin));
  const periods = line.basis === 'monthly' ? line.months ?? 1 : 1;
  return { list: round(round(prorated * line.quantity) * periods), eu: eu === null ? null : round(round(eu * line.quantity) * periods),
    bp: bp === null ? null : round(round(bp * line.quantity) * periods) };
}
export function makeQuote(item: CatalogItem, quantity: number, base: CatalogPriceCalculation | null, family: Family | null, terms: Terms) {
  const lines: QuoteLine[] = [];
  const rate = (s: string) => s === '' ? null : Number(s) / 100;
  const discount = rate(terms.discount), margin = rate(terms.margin);
  let error = '';
  const add = (p: CatalogItem, calc: CatalogPriceCalculation | null, year: number | null, months: number, basis?: QuoteLine['basis']) => {
    if (!calc || calc.total === null || !calc.tierBreakdown.length) { error = p.partNumber + ' 缺少所選價格層級的單價。'; return; }
    if (lines.length + calc.tierBreakdown.length > 986) { error = '估價明細超過 SQO 範本的 986 列。'; return; }
    for (const tier of calc.tierBreakdown) lines.push({ partNumber: p.partNumber, description: p.description,
      quantity: tier.quantity, unitPrice: tier.unitPrice, year, months, basis, discount, margin });
  };
  if ([discount, margin].some(n => n !== null && (!Number.isFinite(n) || n < 0 || n > 1))) error = '折扣及毛利率請輸入 0–100%。';
  else if (quantity <= 0 || !Number.isFinite(quantity)) error = '請輸入有效的授權數量。';
  else if (!Number.isInteger(terms.years) || terms.years < 1 || terms.years > 986 || !Number.isInteger(terms.months) || terms.months < 1 || terms.months > 12) error = '請輸入有效的購買月數。';
  else if (!family) {
    const coverage = (base?.selectedVariant.priceCoverage || item.priceCoverage).toLowerCase();
    if (coverage === 'month' || coverage === 'year') {
      if (coverage === 'year' && terms.months < 12 && !terms.partialApproved) error = '請確認本案年費可按月比例計價。';
      for (let y = 1; !error && y <= terms.years; y++) {
        const months = y === terms.years ? terms.months : 12;
        add(item, base, y, months, coverage === 'month' ? 'monthly' : undefined);
      }
    } else if (terms.years === 1 && terms.months === 12) add(item, base, null, terms.months, 'fixed');
    else error = '價目未提供月價或年價，無法按所選期間換算。';
  }
  else {
    const member = (role: Role) => family.members.find(m => m.role === role);
    const use = (role: Role, year: number, months = 12) => {
      if (error) return;
      const m = member(role);
      if (!m) { error = role + ' 料號待確認，無法估算此情境。'; return; }
      const service = role !== 'license';
      if (service && months < 12 && (!m.annual || (terms.scenario !== 'reinstatement' && !terms.partialApproved))) {
        error = '不足整年的服務須確認該料號可按月比例計價。'; return;
      }
      add(m.item, calculateCatalogPrice(m.item.pricingVariants, quantity), year, months, service ? undefined : 'fixed');
    };
    if (!member('license')) error = '原始買斷料號待確認。';
    if (!error) {
      for (let y = 1; y <= terms.years; y++) {
        const months = y === terms.years ? terms.months : 12;
        use(y === 1 ? terms.scenario : 'renewal', y, months);
        if (terms.support) use('support', y, months);
      }
    }
  }
  const totals = lines.reduce((sum, line) => {
    const a = amounts(line);
    return { list: round(sum.list + a.list), eu: round(sum.eu + (a.eu ?? 0)), bp: round(sum.bp + (a.bp ?? 0)) };
  }, { list: 0, eu: 0, bp: 0 });
  return { lines, error, list: totals.list, eu: discount === null ? null : totals.eu,
    bp: discount === null || margin === null ? null : totals.bp, total: discount === null ? totals.list : totals.eu };
}
