import type { SavedCatalogPricing } from '../CatalogPricingDialog';

export async function downloadSqo(item: SavedCatalogPricing) {
  const currency = item.calculation.selectedVariant.currency;
  const { partNumber, priceLevel, quantity, chargeUnit, priceCoverage, terms, lines } = item;
  const selections = [{ partNumber, priceLevel, quantity, chargeUnit, priceCoverage, terms }];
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
