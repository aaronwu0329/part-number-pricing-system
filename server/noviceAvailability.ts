import {isRedHatFamily} from '../src/lib/productLookup';
import type { InstanaPriceRow } from '../src/lib/types';
import { emptyIntent, noviceOptions, noviceQuery, type NoviceAvailability, type NoviceField, type NoviceIntent } from '../src/noviceIntent';
import { searchCatalog } from './catalogSearch';
const productRowsCache = new WeakMap<InstanaPriceRow[], Map<string, InstanaPriceRow[]>>();
const namesCache = new WeakMap<InstanaPriceRow[], string[]>();
export function getNoviceProducts(rows: InstanaPriceRow[]): string[] {
  let names = namesCache.get(rows);
  if (!names) {
    names = [...new Set([...noviceOptions.product, ...rows.flatMap(row => [row.product_tradename, row.product_name]).filter(Boolean)])].sort((a,b)=>a.localeCompare(b));
    namesCache.set(rows, names);
    const index = new Map<string, InstanaPriceRow[]>();
    for (const row of rows) for (const name of new Set([row.product_tradename, row.product_name].filter(Boolean))) {
      const group = index.get(name) ?? [];
      group.push(row);
      index.set(name, group);
    }
    index.set('Red Hat', rows.filter(row=>isRedHatFamily(row.product_tradename) || isRedHatFamily(row.product_name)));
    productRowsCache.set(rows, index);
  }
  return names;
}
function productRows(rows: InstanaPriceRow[], product: string) {
  if (!product) return rows;
  let cache = productRowsCache.get(rows);
  if (!cache) { cache = new Map(); productRowsCache.set(rows, cache); }
  let subset = cache.get(product);
  if (!subset) {
    const escaped = product.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<![a-z])${escaped}(?![a-z])`, 'i');
    subset = rows.filter(row => pattern.test(`${row.product_tradename} ${row.product_name} ${row.part_description}`));
    cache.set(product, subset);
  }
  return subset;
}

export function getNoviceAvailability(rows: InstanaPriceRow[], input: Partial<NoviceIntent>): NoviceAvailability {
  const options = { ...noviceOptions, product: getNoviceProducts(rows) };
  const intent = { ...emptyIntent };
  for (const key of Object.keys(noviceOptions) as NoviceField[]) {
    const value = input[key] ?? '';
    if (typeof value !== 'string' || (value && !options[key].includes(value))) throw new Error('無效的需求選項');
    intent[key] = value;
  }
  const count = (value: NoviceIntent) => searchCatalog(productRows(rows, value.product), { query: noviceQuery(value), pageSize: 1 }).matchedUniqueParts;
  const counts = {} as NoviceAvailability['counts'];
  for (const key of Object.keys(noviceOptions) as NoviceField[]) {
    counts[key] = Object.fromEntries(options[key].map(value => [value, key === 'product'
      ? new Set(productRows(rows, value).map(row => row.part_number)).size
      : count({ ...intent, [key]: value })]));
  }
  return { counts, total: count(intent) };
}
