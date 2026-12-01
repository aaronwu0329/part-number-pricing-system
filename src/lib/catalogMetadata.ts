import type { InstanaPriceRow } from './types';

export type CatalogLicenseType = 'perpetual' | 'subscription' | '';
export const licenseTypeLabels = { perpetual: '買斷', subscription: '授權訂閱' } as const;

export function normalizePartNumber(value: unknown): string {
  return String(value ?? '').normalize('NFKC').replace(/\s+/g, '').toUpperCase();
}

export function normalizedText(value: unknown): string {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ');
}

// Exact source values only: SaaS, monthly licenses and support upgrades are
// not Subscription License (SL). No product-name/description inference.
export function catalogLicenseType(row: InstanaPriceRow): CatalogLicenseType {
  const type = normalizedText(row.part_type).toLowerCase();
  if (/^(?:perpetual(?: renew)?|license \+ sw subscription & support(?: 12 months)?|sw subscription & support renewal(?: 12 months)?)$/.test(type)) return 'perpetual';
  if (/^(?:sl|subscription license)$/.test(type)) return 'subscription';
  const excelType = normalizedText(row.excelLicenseType).toLowerCase();
  if (/^perpetual(?: renew)?$/.test(excelType)) return 'perpetual';
  if (/^(?:sl|subscription license)$/.test(excelType)) return 'subscription';
  return '';
}

// UT15 contains these platform names verbatim. Other brands stay unclassified.
export function platformFromBrand(value: unknown): string {
  const brand = normalizedText(value).toLowerCase();
  return ({ 'data platform': 'Data Platform', 'automation platform': 'Automation Platform' } as Record<string, string>)[brand] ?? '';
}
