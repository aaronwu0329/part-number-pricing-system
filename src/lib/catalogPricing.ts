import type { CatalogBillingOption, CatalogPriceVariant } from '../api/types';

export interface CatalogPriceCalculation {
  requestedQuantity: number;
  billableQuantity: number;
  billingBlocks: number;
  selectedVariant: CatalogPriceVariant;
  unitPrice: number | null;
  total: number | null;
  pricingMethod: 'linear' | 'simple-tier' | 'graduated-tier' | 'block-tier';
  tierBreakdown: Array<{ quantity: number; unitPrice: number; subtotal: number }>;
}

const validQuantity = (value: number): number => Number.isFinite(value) && value > 0 ? value : 1;

export function billingOptionLabel(option: CatalogBillingOption): string {
  return ({
    upfront: '預付',
    monthly: '月繳',
    quarterly: '季繳',
    annual: '年繳',
    event: '依事件計費'
  })[option];
}

export function priceCoverageEstimateLabel(coverage: string): string {
  const value = coverage.trim().toLowerCase();
  if (/month/.test(value)) return '每月估算價格';
  if (/year|annual|annum/.test(value)) return '每年估算價格';
  if (/hour/.test(value)) return '每小時估算價格';
  if (/day/.test(value)) return '每日估算價格';
  return coverage ? `${coverage} 涵蓋期估算價格` : '單位用量估算價格';
}

export function pricingUnitLabel(unit: string): string {
  const value = unit.trim();
  if (!value || /not applicable/i.test(value)) return '數量';
  const translations: Array<[RegExp, string]> = [
    [/Managed Virtual Server|\bMVS\b/i, 'MVS（受管虛擬伺服器）'],
    [/Processor Value Unit|\bPVU\b/i, 'PVU（處理器價值單位）'],
    [/Virtual Processor Core|\bVPC\b/i, 'VPC（虛擬處理器核心）'],
    [/Resource Value Unit|\bRVU\b/i, 'RVU（資源價值單位）'],
    [/Resource Unit|\bRU\b/i, 'RU（資源單位）'],
    [/Authorized User|Named User|User/i, '使用者數'],
    [/Install/i, '安裝數'],
    [/Instance/i, '實例數'],
    [/Connector/i, '連接器數'],
    [/Virtual Server/i, '虛擬伺服器數'],
    [/Terabyte|\bTB\b/i, 'TB（容量）'],
    [/Core/i, '核心數']
  ];
  return translations.find(([pattern]) => pattern.test(value))?.[1] ?? value;
}

function tierNumber(variant: CatalogPriceVariant, fallback: number): number {
  return variant.quantityTier ?? fallback;
}

export function selectCatalogPriceVariant(
  variants: CatalogPriceVariant[],
  quantity: number,
  chargeUnit?: string
): CatalogPriceVariant | null {
  const matching = variants.filter((variant) => !chargeUnit || variant.chargeUnit === chargeUnit);
  if (!matching.length) return null;
  const requested = validQuantity(quantity);
  const sorted = [...matching].sort((a, b) => tierNumber(a, Number.MAX_SAFE_INTEGER) - tierNumber(b, Number.MAX_SAFE_INTEGER));
  const tierModel = sorted.find((variant) => variant.tierModel)?.tierModel.toLowerCase() ?? '';

  if (tierModel.includes('granular') || tierModel.includes('on demand')) {
    return [...sorted].reverse().find((variant) => tierNumber(variant, 1) <= requested) ?? sorted[0];
  }
  if (tierModel.includes('step') || tierModel.includes('up to')) {
    return sorted.find((variant) => tierNumber(variant, Number.MAX_SAFE_INTEGER) >= requested) ?? sorted[sorted.length - 1];
  }
  return sorted[0];
}

export function calculateCatalogPrice(
  variants: CatalogPriceVariant[],
  quantity: number,
  chargeUnit?: string
): CatalogPriceCalculation | null {
  const requestedQuantity = validQuantity(quantity);
  const candidates = variants.filter((variant) => !chargeUnit || variant.chargeUnit === chargeUnit);
  if (!candidates.length) return null;
  const initialUnitSize = candidates[0].chargeUnitQuantity > 0 ? candidates[0].chargeUnitQuantity : 1;
  const initialBlocks = Math.ceil(requestedQuantity / initialUnitSize);
  const initialVariant = selectCatalogPriceVariant(candidates, initialBlocks, chargeUnit);
  if (!initialVariant) return null;
  const unitSize = initialVariant.chargeUnitQuantity > 0 ? initialVariant.chargeUnitQuantity : 1;
  const requestedBlocks = Math.ceil(requestedQuantity / unitSize);
  const billingBlocks = Math.max(requestedBlocks, initialVariant.minimumOrderQuantity ?? 0);
  const selectedVariant = selectCatalogPriceVariant(candidates, billingBlocks, chargeUnit) ?? initialVariant;
  const billableQuantity = billingBlocks * unitSize;
  const model = selectedVariant.tierModel.toLowerCase();
  let pricingMethod: CatalogPriceCalculation['pricingMethod'] = 'linear';
  let total: number | null = selectedVariant.unitPrice === null ? null : selectedVariant.unitPrice * billingBlocks;
  let tierBreakdown: CatalogPriceCalculation['tierBreakdown'] = selectedVariant.unitPrice === null
    ? []
    : [{ quantity: billingBlocks, unitPrice: selectedVariant.unitPrice, subtotal: selectedVariant.unitPrice * billingBlocks }];

  if (model.includes('granular')) {
    pricingMethod = 'simple-tier';
  } else if (model.includes('step')) {
    pricingMethod = 'graduated-tier';
    let previousLimit = 0;
    let remaining = billingBlocks;
    tierBreakdown = [];
    for (const variant of [...candidates].sort((a, b) => tierNumber(a, Number.MAX_SAFE_INTEGER) - tierNumber(b, Number.MAX_SAFE_INTEGER))) {
      if (remaining <= 0) break;
      if (variant.unitPrice === null) {
        total = null;
        tierBreakdown = [];
        break;
      }
      const limit = tierNumber(variant, Number.MAX_SAFE_INTEGER);
      const tierQuantity = Math.min(remaining, Math.max(0, limit - previousLimit));
      if (tierQuantity > 0) tierBreakdown.push({ quantity: tierQuantity, unitPrice: variant.unitPrice, subtotal: tierQuantity * variant.unitPrice });
      remaining -= tierQuantity;
      previousLimit = limit;
    }
    if (tierBreakdown.length) total = tierBreakdown.reduce((sum, tier) => sum + tier.subtotal, 0);
  } else if (model.includes('up to')) {
    pricingMethod = 'block-tier';
    total = selectedVariant.unitPrice;
    tierBreakdown = selectedVariant.unitPrice === null ? [] : [{ quantity: 1, unitPrice: selectedVariant.unitPrice, subtotal: selectedVariant.unitPrice }];
  }
  return {
    requestedQuantity,
    billableQuantity,
    billingBlocks,
    selectedVariant,
    unitPrice: selectedVariant.unitPrice,
    total,
    pricingMethod,
    tierBreakdown
  };
}
