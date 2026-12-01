import type { CsvStatus, PriceLevel } from '../lib/types';
import type { DeploymentIntent } from '../skills/deploymentRules';
import type { ProductId, SkillAnalysis, SkillValues } from '../skills/types';

export interface AnalyzeRequest {
  scenario: string;
  productId: ProductId;
  values?: SkillValues;
  priceLevel?: PriceLevel;
}

export interface RuleExtractionResult {
  values: SkillValues;
  deploymentIntent?: DeploymentIntent;
}

export type ValueSource = 'default' | 'scenario' | 'manual';

export interface AnalyzeResponse {
  productId: ProductId;
  analysis: SkillAnalysis;
  resolvedValues: SkillValues;
  valueSources: Record<string, ValueSource>;
  extraction: RuleExtractionResult;
  missingFields: string[];
}

export interface FilterOptionsRequest {
  productId: ProductId;
  selectedValues?: SkillValues;
  priceLevel?: PriceLevel;
}

export interface FilterOptionsResponse {
  productId: ProductId;
  availableOptions: Record<string, string[]>;
  invalidSelections: Record<string, string>;
  matchCount: number;
  matchingPartNumbers: string[];
}

export interface BackendStatus {
  backend: 'ready';
  catalog: CsvStatus;
}

export type CatalogFacetKey =
  | 'platform'
  | 'deploymentModel'
  | 'purchaseCategory'
  | 'softwareBrand'
  | 'productTradename'
  | 'productEdition'
  | 'productName'
  | 'partType'
  | 'chargeUnit'
  | 'environment'
  | 'productPlatform'
  | 'priceCoverage';

export interface CatalogSearchRequest {
  query?: string;
  filters?: Partial<Record<CatalogFacetKey, string>>;
  priceLevel?: PriceLevel;
  page?: number;
  pageSize?: number;
}

export interface CatalogFacetDefinition {
  key: CatalogFacetKey;
  label: string;
}

export interface CatalogFacetOption {
  value: string;
  count: number;
}

export interface CatalogItem {
  orderCount?: number;
  frequentlyOrdered?: boolean;
  partNumber: string;
  dealRegistrationCode?: string;
  brandDescription?: string;
  platform?: string;
  licenseType?: 'perpetual' | 'subscription' | '';
  description: string;
  softwareBrand: string;
  productTradename: string;
  productEdition: string;
  productName: string;
  partType: string;
  chargeUnit: string;
  environment: string;
  productPlatform: string;
  priceCoverage: string;
  currency: string;
  priceMin: number | null;
  priceMax: number | null;
  variantCount: number;
  pricingVariants: CatalogPriceVariant[];
  sourceFiles: string[];
}

export type CatalogBillingOption = 'upfront' | 'monthly' | 'quarterly' | 'annual' | 'event';

export interface CatalogPriceVariant {
  id: string;
  chargeUnit: string;
  chargeUnitQuantity: number;
  tierModel: string;
  quantityTier: number | null;
  minimumOrderQuantity: number | null;
  priceCoverage: string;
  billingOptions: CatalogBillingOption[];
  currency: string;
  unitPrice: number | null;
  sourceFile: string;
}

export interface CatalogRecognizedCondition {
  key: CatalogFacetKey | 'billingTerm' | 'productAlias';
  label: string;
  value: string;
  applied: boolean;
}

export interface CatalogQueryInterpretation {
  productPlatforms?: string[];
  notices?: string[];
  originalQuery: string;
  productQuery: string;
  recognized: CatalogRecognizedCondition[];
  suggestedFilters: Partial<Record<CatalogFacetKey, string>>;
  removableTerms: Partial<Record<CatalogFacetKey, string[]>>;
}

export interface CatalogSearchResponse {
  displayPage?: {page:number; totalPages:number; parts:number; rows:number; items:CatalogItem[]};
  relatedOrderedItems?: CatalogItem[];
  frequentOrderPriority?: boolean;
  productFamilyGroups?: Array<{ platform: string; label: string; options: CatalogFacetOption[] }>;
  totalRows: number;
  totalUniqueParts: number;
  matchedRows: number;
  matchedUniqueParts: number;
  page: number;
  pageSize: number;
  totalPages: number;
  priceLevel: PriceLevel;
  facetDefinitions: CatalogFacetDefinition[];
  facets: Record<CatalogFacetKey, CatalogFacetOption[]>;
  items: CatalogItem[];
  interpretation: CatalogQueryInterpretation;
}
