import type { CatalogFacetKey } from './api/types';

export interface CatalogInputState {
  query: string;
  manualFilters: Partial<Record<CatalogFacetKey, string>>;
}

export function stateAfterCatalogTyping(value: string): CatalogInputState {
  return { query: value, manualFilters: {} };
}

export function stateAfterCatalogReset(): CatalogInputState {
  return { query: '', manualFilters: {} };
}

export function queryAfterFacetClear(query: string, terms: string[]): string {
  const uniqueTerms = [...new Set(terms.map((term) => term.trim()).filter(Boolean))]
    .sort((a, b) => b.length - a.length);
  let next = query;
  for (const term of uniqueTerms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    next = next.replace(new RegExp(escaped, 'giu'), ' ');
  }
  return next
    .replace(/\s+/g, ' ')
    .replace(/^[\s，,。；;：:、|/+-]+|[\s，,。；;：:、|/+-]+$/g, '')
    .trim();
}
