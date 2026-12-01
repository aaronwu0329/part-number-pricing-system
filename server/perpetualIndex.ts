import type { InstanaPriceRow, PriceLevel } from '../src/lib/types';
import { catalogItemFromRows } from './catalogSearch';
import type { Family, Role } from '../src/lib/sqoPricing';

const types: Record<string, Role> = {
  'license + sw subscription & support': 'license',
  'sw subscription & support renewal': 'renewal',
  'sw subscriptn & supt reinstatement': 'reinstatement',
  'advanced support 12 months': 'support'
};
const norm = (s?: string) => (s ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const suffix: Record<Role, RegExp> = {
  license: /\s+lic(?:ense)?\s*\+\s*(?:sw|software) (?:subscription (?:&|and) support|s&s)(?: 12\s*mo(?:nths?)?)?$/i,
  renewal: /\s+(?:annual )?(?:sw|software) (?:subscription (?:&|and) support|s&s) (?:renewal|rnwl)(?: 12\s*mo(?:nths?)?)?$/i,
  reinstatement: /\s+(?:sw|software) (?:subscription (?:&|and) support|s&s) reinstate(?:ment)?(?: 12\s*mo(?:nths?)?)?$/i,
  support: /\s+advanced support 12\s*mo(?:nths?)?$/i
};
type Member = {role: Role; rows: InstanaPriceRow[]};
export function buildPerpetualIndex(rows: InstanaPriceRow[]) {
  const priceRows = new Map<string, InstanaPriceRow[]>();
  const groups = new Map<string, Map<string, Member>>();
  const unresolved = new Set<string>();
  for (const row of rows) {
    const variants = priceRows.get(row.part_number) ?? [];
    variants.push(row);
    priceRows.set(row.part_number, variants);
    const type = norm(row.part_type);
    const role = types[type];
    if (!role) {
      if (row.licenseType === 'perpetual' || type === 'saas perpetual license') unresolved.add(row.part_number);
      continue;
    }
    const desc = norm(row.part_description);
    const stem = desc.replace(suffix[role], '');
    const fields = [row.ibm_pid, row.product_name, row.product_tradename, row.software_brand, row.product_version,
      row.product_platform, row.product_language, row.charge_unit, row.charge_unit_qty, row.country,
      row.iso_currncy_code, row.contract_program_code, stem];
    const key = stem !== desc && row.ibm_pid?.trim() && row.product_name?.trim() && row.charge_unit?.trim()
      ? JSON.stringify(fields.map(norm)) : 'single:' + row.part_number;
    const group = groups.get(key) ?? new Map<string, Member>();
    const member = group.get(row.part_number) ?? {role, rows: []};
    member.rows.push(row);
    group.set(row.part_number, member);
    groups.set(key, group);
  }
  const entries = new Map<string, {members: Member[]; warning: string}>();
  let matched = 0, matchedFamilies = 0;
  for (const group of groups.values()) {
    const members = [...group.values()];
    const roles = new Set(members.map(m => m.role));
    const confirmed = members.length > 1 && roles.has('license') && roles.size === members.length;
    if (confirmed) { matched += members.length; matchedFamilies++; }
    for (const [part, member] of group) entries.set(part, {
      members: confirmed ? members : [member],
      warning: confirmed ? '' : '關聯待確認：沒有唯一且完整吻合的產品與授權識別。'
    });
  }
  return {
    item(part: string, level: PriceLevel) {
      const variants = priceRows.get(part);
      return variants ? catalogItemFromRows(variants, level) : null;
    },
    stats: { matchedFamilies, matched, unpaired: entries.size - matched, unclassified: unresolved.size },
    lookup(part: string, level: PriceLevel): Family | null {
      const entry = entries.get(part);
      if (!entry) return unresolved.has(part) ? {members: [], warning: '此永久授權的交易類型待確認。'} : null;
      return {warning: entry.warning, members: entry.members.map(m => ({role: m.role,
        annual: /annual|12\s*mo/i.test(m.rows[0].part_description), item: catalogItemFromRows(m.rows, level)}))};
    }
  };
}
