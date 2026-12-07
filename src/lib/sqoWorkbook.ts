import type { SavedCatalogPricing } from '../CatalogPricingDialog';

export async function downloadSqo(items: SavedCatalogPricing[]) {
  const currency = items[0].calculation.selectedVariant.currency;
  const partNumber = items.length === 1 ? items[0].partNumber : items.length + '項';
  const selections = items.map(({ partNumber, priceLevel, quantity, chargeUnit, priceCoverage, terms }) =>
    ({ partNumber, priceLevel, quantity, chargeUnit, priceCoverage, terms }));
  const lines = items.flatMap(item => item.lines);
  const response = await fetch('/api/export-sqo', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency, lines, selections })
  });
  if (!response.ok) throw new Error(await response.text());
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = 'Demo_' + partNumber + '_' + currency + '.xlsx';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
