import type { InstanaPriceRow, PriceLevel } from '../lib/types';

export type ProductId =
  | 'instana'
  | 'quantum-safe'
  | 'watsonx-orchestrate'
  | 'watsonx-ai'
  | 'watsonx-data'
  | 'watsonx-governance'
  | 'guardium'
  | 'cplex'
  | 'bob'
  | 'informix'
  | 'hashicorp-vault'
  | 'terraform'
  | 'verify'
  | 'qradar'
  | 'aspera'
  | 'websphere'
  | 'lsf'
  | 'mq'
  | 'aiops';

export type FieldValue = string | number | boolean | undefined;
export type SkillValues = Record<string, FieldValue>;

export interface SkillField {
  key: string;
  label: string;
  type: 'select' | 'number' | 'checkbox';
  defaultValue: FieldValue;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  step?: number;
  help?: string;
}

export interface AnalysisMetric {
  label: string;
  value: string | number;
  unit?: string;
}

export interface PartRecommendation {
  partNumber: string;
  description: string;
  relevance: '精準推薦' | '必要搭配' | '條件式推薦';
  reasons: string[];
  quantity?: number;
  unitPrice?: number;
  total?: number;
  currency?: string;
  billingCycle?: string;
  priceNote?: string;
  catalogStatus?: 'verified' | 'unpriced' | 'not-found';
  catalogSource?: string;
  matchStatus?: 'exact' | 'fallback';
}

export interface SkillAnalysis {
  title: string;
  summary: string;
  formula?: string;
  metrics: AnalysisMetric[];
  notes: string[];
  questions: string[];
  recommendations: PartRecommendation[];
}

export interface SkillContext {
  catalogRows: InstanaPriceRow[];
  priceLevel: PriceLevel;
}

export interface ProductSkill {
  id: ProductId;
  name: string;
  shortName: string;
  description: string;
  keywords: string[];
  fields: SkillField[];
  sourceLabel: string;
  ruleSource?: string;
  detectScore(input: string): number;
  analyze(input: string, values: SkillValues, context: SkillContext): SkillAnalysis;
}

export interface WebsiteSkillPart {
  partNumber: string;
  description?: string;
  unitPrice?: number;
  billingCycle?: string;
}

export interface WebsiteSkillConfig {
  id: ProductId;
  name: string;
  shortName: string;
  description: string;
  strategy: ProductId;
  keywords: string[];
  strongKeywords?: string[];
  sourceLabel: string;
  fields: SkillField[];
  parts: Record<string, WebsiteSkillPart>;
}
