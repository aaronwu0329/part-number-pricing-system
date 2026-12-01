export type ProductEdition = 'Standard' | 'Essentials' | 'undecided';
export type DeploymentModel = 'SaaS' | 'Self-Hosted' | 'undecided';
export type BillingTerm = 'Monthly' | 'Annual' | 'Pay per Use' | 'undecided';

export type PriceLevel =
  | 'srp_ref'
  | 'svp_bl'
  | 'svp_d'
  | 'svp_e'
  | 'svp_f'
  | 'svp_g'
  | 'svp_h'
  | 'svp_i'
  | 'svp_j'
  | 'svp_ed'
  | 'svp_gv';

export interface ScenarioSettings {
  edition: ProductEdition;
  deployment: DeploymentModel;
  priceLevel: PriceLevel;
  billingTerm: BillingTerm;
  monthlyIngestGb?: number;
  usageHours?: number;
  showAnnualEstimate?: boolean;
  purchaseModel?: 'Subscription' | 'Perpetual' | 'Renewal' | 'Upgrade' | 'undecided';
  platform?: 'Distributed' | 'LinuxOnZ' | 'undecided';
}

export interface ScenarioAnalysis {
  bareMetal: number;
  vms: number;
  workerNodes: number;
  excludedControlPlane: number;
  excludedPods: number;
  excludedUnderlyingHosts: number;
  totalMvs: number;
  reasons: string[];
  questions: string[];
  incomplete: boolean;
  detectedEdition: ProductEdition;
  detectedDeployment: DeploymentModel;
  detectedBillingTerm: BillingTerm;
}

export interface InstanaPriceRow {
  part_number: string;
  part_description: string;
  software_brand: string;
  product_tradename: string;
  product_name: string;
  part_type: string;
  charge_unit: string;
  price_coverage?: string;
  monthly_billing?: string;
  annual_billing?: string;
  price_start_date: string;
  price_end_date: string;
  iso_currncy_code: string;
  srp_ref: string;
  svp_bl: string;
  svp_d: string;
  svp_e: string;
  svp_f: string;
  svp_g: string;
  svp_h: string;
  svp_i: string;
  svp_j: string;
  svp_ed: string;
  svp_gv: string;
  __source_file?: string;
  [key: string]: string | undefined;
}

export type CatalogPriceRow = InstanaPriceRow;

export interface CandidateResult {
  row: InstanaPriceRow;
  score: number;
  rankGroup: number;
  recommendation: '推薦' | '候選' | '相近';
  reasons: string[];
  missing: string[];
  price: number | null;
  cycle: '月費' | '年費' | '每小時' | '套裝' | '未知';
  quantity: number;
  total: number | null;
}

export interface CsvStatus {
  fileName: string;
  rowCount: number;
  lastModified: string;
  instanaCount: number;
  source: 'auto' | 'upload' | 'none';
}
