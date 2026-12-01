import type { ProductId, SkillAnalysis, SkillValues } from './types';

export type DeploymentIntent = 'saas' | 'on-premise';

const onPremisePatterns = [
  /地端/i,
  /自己的伺服器/i,
  /自己(?:的)?伺服器/i,
  /自有伺服器/i,
  /自建伺服器/i,
  /公司(?:內部)?伺服器/i,
  /內部伺服器/i,
  /本地部署/i,
  /私有部署/i,
  /on[-\s]?prem(?:ise)?/i,
  /self[-\s]?(?:hosted|managed)/i
];

const saasPatterns = [
  /雲端/i,
  /雲上/i,
  /公有雲/i,
  /\bsaas\b/i,
  /ibm cloud(?!\s+pak)/i,
  /amazon web services|\baws\b/i,
  /microsoft azure|\bazure\b/i,
  /google cloud|\bgcp\b/i
];

export function detectDeploymentIntent(input: string): DeploymentIntent | undefined {
  const onPremise = onPremisePatterns.some((pattern) => pattern.test(input));
  const saas = saasPatterns.some((pattern) => pattern.test(input));
  if (onPremise === saas) return undefined;
  return onPremise ? 'on-premise' : 'saas';
}

interface DeploymentFieldMapping {
  field: 'deployment' | 'offering';
  saas: string;
  'on-premise': string;
}

const fieldMappings: Partial<Record<ProductId, DeploymentFieldMapping>> = {
  instana: { field: 'deployment', saas: 'SaaS', 'on-premise': 'Self-Hosted' },
  'watsonx-orchestrate': { field: 'deployment', saas: 'ibm-cloud', 'on-premise': 'software' },
  'watsonx-ai': { field: 'deployment', saas: 'ibm-cloud', 'on-premise': 'software' },
  'watsonx-data': { field: 'deployment', saas: 'multicloud', 'on-premise': 'premium-software' },
  verify: { field: 'offering', saas: 'saas', 'on-premise': 'access-virtual' }
};

export function deploymentFieldValue(
  productId: ProductId,
  fieldKey: string,
  intent: DeploymentIntent | undefined
): string | undefined {
  const mapping = fieldMappings[productId];
  if (!mapping || !intent || mapping.field !== fieldKey) return undefined;
  return mapping[intent];
}

export function resolvedDeploymentIntent(
  productId: ProductId,
  values: SkillValues,
  detectedIntent: DeploymentIntent | undefined
): DeploymentIntent | undefined {
  const mapping = fieldMappings[productId];
  if (!mapping) return detectedIntent;
  const resolved = values[mapping.field];
  if (resolved === mapping.saas) return 'saas';
  if (resolved === mapping['on-premise']) return 'on-premise';
  return detectedIntent;
}

type DeploymentCapability = 'both' | DeploymentIntent;

export const deploymentCapabilities: Record<ProductId, DeploymentCapability> = {
  instana: 'both',
  'quantum-safe': 'on-premise',
  'watsonx-orchestrate': 'both',
  'watsonx-ai': 'both',
  'watsonx-data': 'both',
  'watsonx-governance': 'on-premise',
  guardium: 'on-premise',
  cplex: 'on-premise',
  bob: 'saas',
  informix: 'on-premise',
  'hashicorp-vault': 'on-premise',
  terraform: 'on-premise',
  verify: 'both',
  qradar: 'on-premise',
  aspera: 'saas',
  websphere: 'on-premise',
  lsf: 'on-premise',
  mq: 'on-premise',
  aiops: 'on-premise'
};

export function applyDeploymentRule(
  productId: ProductId,
  intent: DeploymentIntent | undefined,
  analysis: SkillAnalysis
): SkillAnalysis {
  if (!intent) return analysis;

  const label = intent === 'saas' ? 'SaaS／雲端' : 'On-Premise／地端';
  const capability = deploymentCapabilities[productId];
  const metrics = [{ label: '部署類型', value: label }, ...analysis.metrics.filter((metric) => metric.label !== '部署類型')];

  if (capability !== 'both' && capability !== intent) {
    const availableLabel = capability === 'saas' ? 'SaaS／雲端' : 'On-Premise／地端';
    return {
      ...analysis,
      summary: `已辨識為 ${label}，但目前規則庫只有 ${availableLabel} 料號。`,
      formula: undefined,
      metrics,
      notes: [...analysis.notes, '系統不會以另一種部署型態的料號代替，以避免錯誤報價。'],
      questions: [...analysis.questions, `請確認是否改用 ${availableLabel}，或提供 ${label} 的原廠 BOM／料號。`],
      recommendations: []
    };
  }

  return {
    ...analysis,
    metrics,
    notes: [`已依使用者描述套用 ${label} 料號規則。`, ...analysis.notes]
  };
}
