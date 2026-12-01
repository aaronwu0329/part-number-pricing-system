import { productKey, isRedHatFamily } from '../src/lib/productLookup';
const historyNames: Record<string, string[]> = {};
const orderFrequency: Record<string, number> = {};
import type {
  CatalogBillingOption,
  CatalogFacetDefinition,
  CatalogFacetKey,
  CatalogFacetOption,
  CatalogItem,
  CatalogQueryInterpretation,
  CatalogRecognizedCondition,
  CatalogSearchRequest,
  CatalogSearchResponse
} from '../src/api/types';
import type { InstanaPriceRow, PriceLevel } from '../src/lib/types';
import { catalogLicenseType, licenseTypeLabels, normalizePartNumber } from '../src/lib/catalogMetadata';

export const catalogFacetDefinitions: CatalogFacetDefinition[] = [
  { key: 'platform', label: 'Platform' },
  { key: 'productTradename', label: '產品家族' },
  { key: 'deploymentModel', label: '部署方式' },
  { key: 'purchaseCategory', label: '購買需求' },
  { key: 'chargeUnit', label: '授權／計價單位' },
  { key: 'productEdition', label: '版本／Edition' },
  { key: 'productName', label: '產品名稱／型號' },
  { key: 'softwareBrand', label: 'IBM 產品分類' },
  { key: 'partType', label: '授權／料號類型' },
  { key: 'environment', label: '環境' },
  { key: 'productPlatform', label: '平台' },
  { key: 'priceCoverage', label: '價格涵蓋週期' }
];

const deploymentModelCache = new WeakMap<InstanaPriceRow, string>();
const purchaseCategoryCache = new WeakMap<InstanaPriceRow, string>();
const productEnvironmentCache = new WeakMap<InstanaPriceRow, string>();
const searchValueCache = new WeakMap<InstanaPriceRow, string>();
const searchTokenCache = new WeakMap<InstanaPriceRow, string[]>();
const semanticTextCache = new WeakMap<InstanaPriceRow, string>();

export function deploymentModel(row: InstanaPriceRow): string {
  const cached = deploymentModelCache.get(row);
  if (cached !== undefined) return cached;
  // Subscription billing and the download filename do not establish hosting.
  const text = [row.product_name, row.part_description]
    .filter(Boolean).join(' ').toLocaleLowerCase();
  const selfManaged = /\bself[ -]?(?:hosted|managed)\b|\bon[ -]?prem(?:ises?)?\b|\bconfluent\s+(?:platform|private cloud)\b|\bcloud\s+pak\b/.test(text);
  const hosted = /\bsaas\b|\bas a service\b|\bon demand\b|\bcloud(?!\s+(?:pak|native))\b/.test(text);
  const softwareLicense = !/saas/i.test(row.part_type ?? '') && /licen[cs]e|software subscription|s&s/i.test(row.part_type ?? '');
  const value = selfManaged ? '地端／自行管理' : hosted ? '雲端／SaaS' : softwareLicense ? '地端／自行管理' : '未指定部署方式';
  deploymentModelCache.set(row, value);
  return value;
}

function legacyPurchaseCategory(row: InstanaPriceRow): string {
  const cached = purchaseCategoryCache.get(row);
  if (cached !== undefined) return cached;
  const text = [row.part_type, row.part_description].filter(Boolean).join(' ').toLocaleLowerCase();
  let value = '其他料號類型';
  if (/reinstat/.test(text)) value = '恢復已中斷的維護';
  else if (/renewal|renew\b/.test(text)) value = '續約／維護續約';
  else if (/trade[ -]?up|upgrade|migration/.test(text)) value = '升級／轉換既有授權';
  else if (/overage|add[ -]?on|additional/.test(text)) value = '加購／超額用量';
  else if (/advanced support|premium support/.test(text)) value = '進階支援';
  else if (/subscription|sbscrptn|saas/.test(text)) value = '訂閱授權／服務';
  else if (/maintenance|support|s&s/.test(text) && !/licen[cs]e|\blic\b|acq/.test(text)) value = '支援與維護';
  else if (/licen[cs]e|\blic\b|acq|appliance install/.test(text)) value = '新購授權／設備';
  purchaseCategoryCache.set(row, value);
  return value;
}

export function purchaseCategory(row: InstanaPriceRow): string {
  const license = catalogLicenseType(row);
  if (license) return licenseTypeLabels[license];
  const legacy = legacyPurchaseCategory(row);
  return legacy === '訂閱授權／服務' ? '服務／其他授權' : legacy;
}

function matchesPurchase(row: InstanaPriceRow, categories: Set<string>): boolean {
  return categories.has(purchaseCategory(row)) || categories.has(legacyPurchaseCategory(row));
}

const editionRules: Array<{ label: string; pattern: RegExp }> = [
  { label: 'Advanced Enterprise', pattern: /\badvanced\s+enterprise(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Essentials', pattern: /\bessentials?(?!\s+(?:support|service|subscription|maintenance))\b/i },
  { label: 'Standard', pattern: /\bstandard(?!\s+(?:support|service|subscription|maintenance))\b/i },
  { label: 'Enterprise', pattern: /\benterprise(?!\s+(?:support|service|subscription|maintenance))\b/i },
  { label: 'Premium', pattern: /\bpremium(?!\s+(?:support|service|subscription|maintenance))\b/i },
  { label: 'Advanced', pattern: /\badvanced(?!\s+(?:support|service|subscription|maintenance))\b/i },
  { label: 'Community', pattern: /\bcommunity(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Developer', pattern: /\bdeveloper(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Development', pattern: /\bdevelopment(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Workgroup', pattern: /\bworkgroup(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Express', pattern: /\bexpress(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Foundation', pattern: /\bfoundation(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Professional', pattern: /\bprofessional(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Ultimate', pattern: /\bultimate(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Base', pattern: /\bbase(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Basic', pattern: /\bbasic(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Lite', pattern: /\blite(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Trial', pattern: /\btrial(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Free', pattern: /\bfree(?:\s+edition|\s+ed(?:ition|t)?\b|\b)/i },
  { label: 'Virtual', pattern: /\bvirtual\s+edition\b/i }
];
const productEditionCache = new WeakMap<InstanaPriceRow, string>();

export function productEdition(row: InstanaPriceRow): string {
  const cached = productEditionCache.get(row);
  if (cached !== undefined) return cached;
  const csvVersion = row.product_version?.trim() ?? '';
  if (csvVersion && !/^(?:n\/?ap|not applicable|none)$/i.test(csvVersion)) {
    productEditionCache.set(row, csvVersion);
    return csvVersion;
  }
  const text = [row.product_name, row.part_description, row.pid_description].filter(Boolean).join(' ');
  const matches = editionRules
    .map((rule, priority) => ({ rule, priority, index: text.search(rule.pattern) }))
    .filter((match) => match.index >= 0)
    .sort((a, b) => a.index - b.index || a.priority - b.priority);
  const edition = matches[0]?.rule.label ?? '';
  productEditionCache.set(row, edition);
  return edition;
}

export function productEnvironment(row: InstanaPriceRow): string {
  const cached = productEnvironmentCache.get(row);
  if (cached !== undefined) return cached;
  const text = [
    row.product_platform,
    row.product_name,
    row.part_description,
    row.pid_description,
    row.product_group,
    row.product_subgroup
  ].filter(Boolean).join(' ').toLocaleLowerCase();
  let value = '未指定環境';
  if (/\b(?:non[ -]?prod(?:uction)?|pre[ -]?production)\b|development(?:\s+environment)?|\btest(?:ing)?\s+environment?/.test(text)) value = '非正式環境';
  else if (/\bproduction\b/.test(text)) value = '正式環境';
  else if (/linux\s+(?:on|for)\s+(?:(?:ibm|system)\s*)?z|linuxone|\bz\/?os\b|\bibm\s*z(?:\b|\d)|\bsystem\s*z\b|\bz\s*systems?\b|mainframe|zenterprise|\bzseries\b/.test(text)) value = 'IBM Z／LinuxONE／大型主機';
  else if (/windows|win32|win64/.test(text)) value = 'Windows／x86';
  else if (/\baix\b|ibm\s+power|power\s+systems?|powerpc|\bppc\b/.test(text)) value = 'AIX／IBM Power';
  else if (/openshift|kubernetes|container/.test(text)) value = '容器／OpenShift';
  else if (/\blinux\b|red\s*hat|\brhel\b|ubuntu|suse/.test(text)) value = 'Linux／x86';
  else if (/solaris|hp[ -]?ux|\bunix\b/.test(text)) value = 'UNIX／其他平台';
  else if (/\bx86\b|\bx64\b|amd64|distributed/.test(text)) value = 'Distributed／一般伺服器';
  productEnvironmentCache.set(row, value);
  return value;
}

const facetValueReaders: Record<CatalogFacetKey, (row: InstanaPriceRow) => string> = {
  platform: (row) => row.platform ?? '',
  deploymentModel,
  purchaseCategory,
  softwareBrand: (row) => row.software_brand ?? '',
  productTradename: (row) => row.product_tradename ?? '',
  productEdition,
  productName: (row) => row.product_name ?? '',
  partType: (row) => row.part_type ?? '',
  chargeUnit: (row) => row.charge_unit ?? '',
  environment: productEnvironment,
  productPlatform: (row) => row.product_platform ?? '',
  priceCoverage: (row) => row.price_coverage ?? ''
};

const searchValue = (row: InstanaPriceRow): string => {
  const cached = searchValueCache.get(row);
  if (cached !== undefined) return cached;
  const value = [
    row.part_number,
    row.part_description,
    row.software_brand,
    row.product_tradename,
    row.product_name,
    row.product_group,
    row.pid_description,
    row.ibm_pid,
    row.subscription_id,
    row.product_version,
    row.product_subgroup,
    row.brand_family,
    row.terms_of_use_name,
    row.service_description_name,
    row.saas_part_type,
    row.tier_model,
    row.quantity_tier,
    row.contract_program_code,
    row.product_language,
    row.part_type,
    row.charge_unit,
    row.product_platform
  ].filter(Boolean).join(' ').toLocaleLowerCase();
  searchValueCache.set(row, value);
  return value;
};

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

interface SemanticQuery {
  productQuery: string;
  deployments: Set<string>;
  purchases: Set<string>;
  chargeMatchers: RegExp[];
  billingMatchers: RegExp[];
  recognized: CatalogRecognizedCondition[];
  suggestedFilters: Partial<Record<CatalogFacetKey, string>>;
  exactFacets: Partial<Record<CatalogFacetKey, string>>;
  removableTerms: Partial<Record<CatalogFacetKey, string[]>>;
  fuzzyProductFamily?: string;
  literalFacets?: Partial<Record<CatalogFacetKey, string>>;
  notices?: string[];
}

interface SemanticRule {
  pattern: RegExp;
  key: CatalogRecognizedCondition['key'];
  label: string;
  value: string;
  categories?: string[];
  matcher?: RegExp;
}

const productAliasRules: SemanticRule[] = [
  { pattern: /^\s*(?:watson|waston|watons?)\s*$/giu, key: 'productAlias', label: '產品關鍵字', value: 'watsonx' },
  { pattern: /(?:\bwatsonx?\s*)?\.(?:data|dta|dat)\b|\bwatsonx\.(?:data|dta|dat)\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'watsonx.data' },
  { pattern: /(?:\bwatsonx?\s*)?\.(?:ai|ia)\b|\bwatsonx\.(?:ai|ia)\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'watsonx.ai' },
  { pattern: /(?:\bwatsonx?\s*)?\.(?:governance|gov)\b|\bwatsonx\s+governance\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'watsonx.governance' },
  { pattern: /\b(?:ibm\s+)?watsonx?\s+(?:orchestrate|ochestrate|orchestate|orchesrate)\b|\b(?:orchestrate|ochestrate|orchestate|orchesrate)\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'IBM watsonx Orchestrate' },
  { pattern: /\b(?:ibm\s+)?mq\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'MQ' },
  { pattern: /訊息佇列|消息佇列|message\s+queue/giu, key: 'productAlias', label: '產品關鍵字', value: 'IBM MQ' },
  { pattern: /應用效能監控|application\s+performance\s+monitoring|\bAPM\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'Instana' },
  { pattern: /基礎架構即程式碼|infrastructure\s+as\s+code|\bIaC\b/giu, key: 'productAlias', label: '產品關鍵字', value: 'Terraform' },
  { pattern: /數學最佳化|最佳化引擎/giu, key: 'productAlias', label: '產品關鍵字', value: 'CPLEX' },
  { pattern: /AI\s*治理/giu, key: 'productAlias', label: '產品關鍵字', value: 'watsonx.governance' },
  { pattern: /資料安全平台/giu, key: 'productAlias', label: '產品關鍵字', value: 'Guardium' },
  { pattern: /金鑰保管|祕密管理|秘密管理/giu, key: 'productAlias', label: '產品關鍵字', value: 'Vault' }
];

const deploymentRules: SemanticRule[] = [
  { pattern: /\bSaaS\b|\bSASS\b|IBM\s*Cloud|公有雲|雲端|cloud/giu, key: 'deploymentModel', label: '部署方式', value: '雲端／SaaS', categories: ['雲端／SaaS'] },
  { pattern: /self[ -]?(?:hosted|managed)|on[ -]?prem(?:ises?)?|地端|自行管理|本地部署|私有雲|自己的?伺服器|自有伺服器|自建|裸機/giu, key: 'deploymentModel', label: '部署方式', value: '地端／自行管理', categories: ['地端／自行管理'] }
];

const environmentRules: SemanticRule[] = [
  { pattern: /非正式環境|測試環境|\b(?:non[ -]?prod(?:uction)?|pre[ -]?production)\b/giu, key: 'environment', label: '環境', value: '非正式環境' },
  { pattern: /正式環境|\bproduction\b/giu, key: 'environment', label: '環境', value: '正式環境' },
  { pattern: /linux\s+(?:on|for)\s+(?:(?:ibm|system)\s*)?z|linuxone|\bz\/?os\b|\bibm\s*z(?:\b|\d)|\bsystem\s*z\b|\bz\s*systems?\b|mainframe|大型主機/giu, key: 'environment', label: '環境', value: 'IBM Z／LinuxONE／大型主機' },
  { pattern: /(?:microsoft\s+)?windows(?:\s+(?:x86|x64))?|win32|win64/giu, key: 'environment', label: '環境', value: 'Windows／x86' },
  { pattern: /\baix\b|ibm\s+power|power\s+systems?|powerpc|\bppc\b/giu, key: 'environment', label: '環境', value: 'AIX／IBM Power' },
  { pattern: /openshift|kubernetes|container|容器/giu, key: 'environment', label: '環境', value: '容器／OpenShift' },
  { pattern: /(?:red\s*hat\s+enterprise\s+)?linux(?:\s+(?:x86|x64))?|\brhel\b|ubuntu|suse/giu, key: 'environment', label: '環境', value: 'Linux／x86' },
  { pattern: /solaris|hp[ -]?ux|\bunix\b/giu, key: 'environment', label: '環境', value: 'UNIX／其他平台' },
  { pattern: /distributed|一般伺服器|\bx86\b|\bx64\b|amd64/giu, key: 'environment', label: '環境', value: 'Distributed／一般伺服器' }
];

const purchaseRules: SemanticRule[] = [
  { pattern: /訂閱授權[／/]服務/giu, key: 'purchaseCategory', label: '購買需求', value: '訂閱相關料號', categories: ['授權訂閱', '服務／其他授權'] },
  { pattern: /服務[／/]其他授權/giu, key: 'purchaseCategory', label: '購買需求', value: '服務／其他授權', categories: ['服務／其他授權'] },
  { pattern: /買斷|永久授權|perpetual(?:\s+renew)?/giu, key: 'purchaseCategory', label: '購買需求', value: '買斷', categories: ['買斷'] },
  { pattern: /授權訂閱|訂閱授權|subscription\s+license|\bSL\b/giu, key: 'purchaseCategory', label: '購買需求', value: '授權訂閱', categories: ['授權訂閱'] },
  { pattern: /恢復已中斷的維護|恢復維護|維護恢復|reinstatement|reinstate/giu, key: 'purchaseCategory', label: '購買需求', value: '恢復已中斷的維護', categories: ['恢復已中斷的維護'] },
  { pattern: /維護合約|維護續約|續約|renewal|\brenew\b/giu, key: 'purchaseCategory', label: '購買需求', value: '續約／維護續約', categories: ['續約／維護續約'] },
  { pattern: /升級|移轉|轉換授權|trade[ -]?up|upgrade|migration/giu, key: 'purchaseCategory', label: '購買需求', value: '升級／轉換既有授權', categories: ['升級／轉換既有授權'] },
  { pattern: /加購|超額|overage|add[ -]?on|additional/giu, key: 'purchaseCategory', label: '購買需求', value: '加購／超額用量', categories: ['加購／超額用量'] },
  { pattern: /進階支援|高級支援|advanced\s+support|premium\s+support/giu, key: 'purchaseCategory', label: '購買需求', value: '進階支援', categories: ['進階支援'] },
  { pattern: /訂閱|subscription|sbscrptn/giu, key: 'purchaseCategory', label: '購買需求', value: '訂閱授權／服務', categories: ['訂閱授權／服務'] },
  { pattern: /新購|買斷|永久授權|perpetual|acquisition/giu, key: 'purchaseCategory', label: '購買需求', value: '新購授權／設備', categories: ['新購授權／設備'] },
  { pattern: /支援與維護|技術支援|軟體維護|\bmaintenance\b|\bsupport\b|S&S/giu, key: 'purchaseCategory', label: '購買需求', value: '支援與維護', categories: ['支援與維護'] },
  { pattern: /其他料號類型|other\s+part\s+type/giu, key: 'purchaseCategory', label: '購買需求', value: '其他料號類型', categories: ['其他料號類型'] },
  { pattern: /支援|維護/giu, key: 'purchaseCategory', label: '購買需求', value: '維護相關料號', categories: ['支援與維護', '續約／維護續約'] }
];

const chargeRules: SemanticRule[] = [
  { pattern: /(?:\d[\d,.]*\s*)?(?:處理器價值單位|processor\s+value\s+units?|\bPVU\b)/giu, key: 'chargeUnit', label: '計價單位', value: 'PVU', matcher: /processor value unit|\bpvu\b/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:虛擬處理器核心|virtual\s+processor\s+cores?|\bVPC\b)/giu, key: 'chargeUnit', label: '計價單位', value: 'VPC', matcher: /virtual processor core|\bvpc\b/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:資源價值單位|resource\s+value\s+units?|\bRVU\b)/giu, key: 'chargeUnit', label: '計價單位', value: 'RVU', matcher: /resource value unit|\brvu\b/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:資源單位|resource\s+units?|\bRU\b)/giu, key: 'chargeUnit', label: '計價單位', value: 'RU', matcher: /resource unit|\bru\b/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:受管虛擬伺服器|managed\s+virtual\s+servers?|\bMVS\b)/giu, key: 'chargeUnit', label: '計價單位', value: 'MVS', matcher: /managed virtual server|\bmvs\b/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:授權使用者|指定使用者|Named Users?|Authorized Users?)/giu, key: 'chargeUnit', label: '計價單位', value: '使用者', matcher: /authorized user|named user|user/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:安裝實例|Installs?)/giu, key: 'chargeUnit', label: '計價單位', value: '安裝實例', matcher: /install/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?:連接器|Connectors?)/giu, key: 'chargeUnit', label: '計價單位', value: '連接器', matcher: /connector/i },
  { pattern: /(?:\d[\d,.]*\s*)?(?<![a-z])(?:TB|Terabytes?)(?![a-z])/giu, key: 'chargeUnit', label: '計價單位', value: 'TB', matcher: /terabyte|\btb\b/i }
];

const billingRules: SemanticRule[] = [
  { pattern: /月繳|每月|按月|(?<![\p{L}\p{N}])月(?![\p{L}\p{N}])|monthly|per\s+month/giu, key: 'billingTerm', label: '計價週期', value: '月繳', matcher: /monthly|per month|\bmonth\b/i },
  { pattern: /年繳|每年|年度|一年|按年|(?<![\p{L}\p{N}])年(?![\p{L}\p{N}])|annual(?:ly)?|per\s+annum|12\s*months?/giu, key: 'billingTerm', label: '計價週期', value: '年繳', matcher: /annual|per annum|per year|12 months?|\byear\b/i }
];

const indexedFacetKeys: CatalogFacetKey[] = [
  'productTradename', 'productEdition', 'productName', 'chargeUnit',
  'environment', 'softwareBrand', 'partType', 'priceCoverage'
];
const advancedFuzzyFacetKeys = new Set<CatalogFacetKey>([
  'environment', 'softwareBrand', 'partType', 'priceCoverage'
]);
const advancedFieldLabelPatterns: Partial<Record<CatalogFacetKey, RegExp>> = {
  softwareBrand: /(?:ibm\s*)?產品分類/giu,
  partType: /授權\s*[／/]\s*料號(?:類型)?|授權類型|料號類型/giu,
  priceCoverage: /價格涵蓋週期|涵蓋週期/giu
};
interface CatalogTermIndex {
  exact: Record<string, Map<string, string>>;
  ordered: Record<string, string[]>;
  familiesByProductName: Map<string, string[]>;
  familyPartCounts: Map<string, number>;
}
const termIndexCache = new WeakMap<InstanaPriceRow[], CatalogTermIndex>();
const partIndexCache = new WeakMap<InstanaPriceRow[], Map<string, InstanaPriceRow[]>>();
const exactProductRowsCache = new WeakMap<InstanaPriceRow[], Map<string, { rows: InstanaPriceRow[]; key: 'productTradename' | 'productName'; value: string }>>();
function exactProductRows(rows: InstanaPriceRow[]) {
  let index = exactProductRowsCache.get(rows);
  if (!index) {
    index = new Map();
    // A bare name can identify a family and a product in another family.
    // Preserve both sets; field-labeled queries provide an exact disambiguation.
    for (const key of ['productTradename', 'productName'] as const) {
      for (const row of rows) {
        const value = facetValueReaders[key](row).trim();
        if (!value) continue;
        for (const token of [`literal-case:${value}`, `literal:${literalKey(value)}`, normalizedTerm(value)]) {
          const entry = index.get(token);
          if (entry) {
            entry.rows.push(row);
            if (entry.value !== value) entry.value = ''; // ambiguous normalized name: no invented selection
          } else index.set(token, { rows: [row], key, value });
        }
      }
    }
    for (const entry of index.values()) entry.rows = [...new Set(entry.rows)];
    exactProductRowsCache.set(rows, index);
  }
  return index;
}
function partIndex(rows: InstanaPriceRow[]): Map<string, InstanaPriceRow[]> {
  let index = partIndexCache.get(rows);
  if (!index) {
    index = new Map();
    for (const row of rows) {
      const part = normalizePartNumber(row.part_number);
      if (!part) continue;
      const variants = index.get(part) ?? [];
      variants.push(row);
      index.set(part, variants);
    }
    partIndexCache.set(rows, index);
  }
  return index;
}
const uniquePartCountCache = new WeakMap<InstanaPriceRow[], number>();
const searchResponseCache = new WeakMap<InstanaPriceRow[], Map<string, CatalogSearchResponse>>();
const maxCachedSearches = 24;

function searchRequestCacheKey(
  query: string,
  filters: Partial<Record<CatalogFacetKey, string>>,
  priceLevel: PriceLevel,
  requestedPage: number,
  pageSize: number
): string {
  return JSON.stringify([
    query,
    priceLevel,
    requestedPage,
    pageSize,
    catalogFacetDefinitions.map(({ key }) => clean(filters[key]))
  ]);
}

function normalizedTerm(value: string): string {
  return value.toLocaleLowerCase().replace(/[\s，,。；;：:、|/()（）_-]+/g, '');
}

function containsWholeValue(query: string, value: string): boolean {
  const haystack = query.toLocaleLowerCase();
  const needle = value.toLocaleLowerCase();
  let position = haystack.indexOf(needle);
  while (position >= 0) {
    const before = position === 0 ? '' : haystack[position - 1];
    const afterIndex = position + needle.length;
    const after = afterIndex >= haystack.length ? '' : haystack[afterIndex];
    const startsCleanly = !before || !/[a-z0-9]/i.test(before) || !/[a-z0-9]/i.test(needle[0]);
    const endsCleanly = !after || !/[a-z0-9]/i.test(after) || !/[a-z0-9]/i.test(needle[needle.length - 1]);
    if (startsCleanly && endsCleanly) return true;
    position = haystack.indexOf(needle, position + 1);
  }
  return false;
}

function fuzzyTokenScore(queryToken: string, valueToken: string): number {
  if (queryToken === valueToken) return 4;
  if (Math.min(queryToken.length, valueToken.length) < 4) return 0;
  if (valueToken.includes(queryToken) || (queryToken.includes(valueToken) && valueToken.length >= queryToken.length * 0.75)) return 2;
  if (isSingleAdjacentTransposition(queryToken, valueToken)) return 3;
  const limit = Math.max(queryToken.length, valueToken.length) >= 9 ? 2 : 1;
  return editDistance(queryToken, valueToken, limit) <= limit ? 3 : 0;
}

function isSingleAdjacentTransposition(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  const differences: number[] = [];
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) differences.push(index);
    if (differences.length > 2) return false;
  }
  return differences.length === 2
    && differences[1] === differences[0] + 1
    && left[differences[0]] === right[differences[1]]
    && left[differences[1]] === right[differences[0]];
}

function productTokenScore(queryToken: string, valueToken: string): number {
  if (queryToken === valueToken) return 5;
  // A short word buried in a longer misspelling ("strat" in "orchestratre")
  // must not outrank the near-exact product token "orchestrate".
  if (Math.min(queryToken.length, valueToken.length) >= 3 && valueToken.includes(queryToken)) return 4;
  if (queryToken.length <= 3 && valueToken.startsWith(queryToken)) return 4;
  if (isSingleAdjacentTransposition(queryToken, valueToken)) return 4;
  const limit = Math.max(queryToken.length, valueToken.length) >= 9 ? 2 : 1;
  if (Math.min(queryToken.length, valueToken.length) >= 2 && editDistance(queryToken, valueToken, limit) <= limit) return 3;
  const sharedLength = Math.min(queryToken.length, valueToken.length);
  if (sharedLength >= 3 && valueToken.length >= queryToken.length && editDistance(queryToken, valueToken.slice(0, queryToken.length), 1) <= 1) return 3;
  if (queryToken.includes(valueToken) && valueToken.length >= queryToken.length * 0.75) return 2;
  return 0;
}

function fuzzyProductValueSuggestion(query: string, values: string[], popularity = new Map<string, number>()): string | undefined {
  const allQueryTokens = wordTokens(query).filter((token) => token !== 'ibm');
  const longQueryTokens = allQueryTokens.filter((token) => token.length >= 3);
  const queryTokens = longQueryTokens.length ? longQueryTokens : allQueryTokens;
  if (!queryTokens.length) return undefined;
  const candidates = values.map((value) => {
    const valueTokens = wordTokens(value).filter((token) => token !== 'ibm');
    const scores = queryTokens.map((queryToken) => Math.max(0, ...valueTokens.map((valueToken) => productTokenScore(queryToken, valueToken))));
    if (scores.some((score) => score === 0)) return null;
    return {
      value,
      score: scores.reduce((sum, score) => sum + score, 0) * 100
        - Math.max(0, valueTokens.length - queryTokens.length) * 10
        - Math.abs(normalizedTerm(value).length - normalizedTerm(query).length),
      exactMatches: scores.filter((score) => score === 5).length,
      popularity: popularity.get(value) ?? 0
    };
  }).filter((candidate): candidate is { value: string; score: number; exactMatches: number; popularity: number } => Boolean(candidate));
  candidates.sort((a, b) => b.score - a.score || b.exactMatches - a.exactMatches || b.popularity - a.popularity || a.value.length - b.value.length);
  const [best, runnerUp] = candidates;
  if (!best || best.score < 250) return undefined;
  if (runnerUp && best.score === runnerUp.score && best.exactMatches === runnerUp.exactMatches && best.popularity === runnerUp.popularity) return undefined;
  return best.value;
}

function fuzzyFacetSuggestion(query: string, values: string[]): string | undefined {
  const queryTokens = wordTokens(query).filter((token) => token.length >= 4);
  if (!queryTokens.length) return undefined;
  const candidates = values.map((value) => {
    const valueTokens = wordTokens(value);
    const tokenScores = queryTokens.map((queryToken) => Math.max(0, ...valueTokens.map((valueToken) => fuzzyTokenScore(queryToken, valueToken))));
    return {
      value,
      score: tokenScores.reduce((sum, score) => sum + score, 0),
      matched: tokenScores.filter(Boolean).length,
      approximate: tokenScores.some((score) => score === 2 || score === 3)
    };
  }).filter((candidate) => candidate.score > 0 && (candidate.approximate || candidate.matched >= 2));
  candidates.sort((a, b) => b.score - a.score || b.matched - a.matched || a.value.length - b.value.length);
  const [best, runnerUp] = candidates;
  if (!best) return undefined;
  if (runnerUp && best.score === runnerUp.score && best.matched === runnerUp.matched) return undefined;
  return best.value;
}

function fuzzyMatchedTerms(query: string, value: string): string[] {
  const valueTokens = wordTokens(value);
  return [...query.matchAll(/[\p{L}\p{N}]+/gu)]
    .map((match) => match[0])
    .filter((queryToken) => queryToken.length >= 4 && valueTokens.some((valueToken) => fuzzyTokenScore(queryToken.toLocaleLowerCase(), valueToken) > 0));
}

function catalogTermIndex(rows: InstanaPriceRow[]): CatalogTermIndex {
  const cached = termIndexCache.get(rows);
  if (cached) return cached;
  const exact: Record<string, Map<string, string>> = {};
  const ordered: Record<string, string[]> = {};
  for (const key of indexedFacetKeys) {
    const values = [...new Set(rows.map((row) => facetValueReaders[key](row).trim()).filter(Boolean))];
    exact[key] = new Map(values.map((value) => [normalizedTerm(value), value]));
    ordered[key] = values.sort((a, b) => normalizedTerm(b).length - normalizedTerm(a).length);
  }
  const familySets = new Map<string, Set<string>>();
  const familyParts = new Map<string, Set<string>>();
  for (const row of rows) {
    const productName = row.product_name?.trim();
    const family = row.product_tradename?.trim();
    if (!productName || !family) continue;
    const families = familySets.get(normalizedTerm(productName)) ?? new Set<string>();
    families.add(family);
    familySets.set(normalizedTerm(productName), families);
    const parts = familyParts.get(family) ?? new Set<string>();
    if (row.part_number.trim()) parts.add(row.part_number.trim().toUpperCase());
    familyParts.set(family, parts);
  }
  const familiesByProductName = new Map([...familySets].map(([key, values]) => [key, [...values]]));
  const familyPartCounts = new Map([...familyParts].map(([family, parts]) => [family, parts.size]));
  const index = { exact, ordered, familiesByProductName, familyPartCounts };
  termIndexCache.set(rows, index);
  return index;
}

export function resolveCatalogProductFamily(rows: InstanaPriceRow[], query: string): string | undefined {
  const cleanedQuery = clean(query);
  if (!cleanedQuery) return undefined;
  const index = catalogTermIndex(rows);
  const normalizedQuery = normalizedTerm(cleanedQuery);
  const exact = index.exact.productTradename.get(normalizedQuery);
  if (exact) return exact;
  const exactProductName = index.exact.productName.get(normalizedQuery);
  if (exactProductName) {
    const families = index.familiesByProductName.get(normalizedTerm(exactProductName)) ?? [];
    if (families.length === 1) return families[0];
  }
  const oneTypoCandidates = index.ordered.productTradename.filter((value) => {
    const normalizedValue = normalizedTerm(value);
    if (Math.abs(normalizedQuery.length - normalizedValue.length) > 1) return false;
    return isSingleAdjacentTransposition(normalizedQuery, normalizedValue)
      || editDistance(normalizedQuery, normalizedValue, 1) <= 1;
  });
  const oneTypoFamily = oneTypoCandidates.length === 1 ? oneTypoCandidates[0] : undefined;
  const oneTypoProductNames = index.ordered.productName.filter((value) => {
    const normalizedValue = normalizedTerm(value);
    if (Math.abs(normalizedQuery.length - normalizedValue.length) > 1) return false;
    return isSingleAdjacentTransposition(normalizedQuery, normalizedValue)
      || editDistance(normalizedQuery, normalizedValue, 1) <= 1;
  });
  const relatedFamilies = new Set(oneTypoProductNames.flatMap((value) => index.familiesByProductName.get(normalizedTerm(value)) ?? []));
  const productNameFamily = relatedFamilies.size === 1 ? [...relatedFamilies][0] : undefined;
  if (productNameFamily) return productNameFamily;
  if (oneTypoFamily) return oneTypoFamily;
  const tokens = wordTokens(cleanedQuery).filter(token => token !== 'ibm');
  if (tokens.length === 1 && tokens[0].length >= 3) {
    // Short product names should prefer the main catalog family, not the
    // shortest niche family (e.g. Informix Editions instead of Informix 4GL).
    const candidates = index.ordered.productTradename.map(value => ({
      value, score: Math.max(0, ...wordTokens(value).map(token => productTokenScore(tokens[0], token))),
      count: index.familyPartCounts.get(value) ?? 0
    })).filter(candidate => candidate.score >= 4);
    candidates.sort((a,b) => b.score-a.score || b.count-a.count);
    if (candidates[0]) return candidates[0].value;
  }
  const family = fuzzyProductValueSuggestion(cleanedQuery, index.ordered.productTradename, index.familyPartCounts);
  if (family) return family;
  const product = fuzzyProductValueSuggestion(cleanedQuery, index.ordered.productName);
  const families = product ? index.familiesByProductName.get(normalizedTerm(product)) ?? [] : [];
  return families.length === 1 ? families[0] : undefined;
}

export function prepareCatalogSearch(rows: InstanaPriceRow[]): void {
  catalogTermIndex(rows);
  partIndex(rows);
  exactProductRows(rows);
  if (!uniquePartCountCache.has(rows)) {
    uniquePartCountCache.set(rows, new Set(rows.map((row) => row.part_number.trim().toUpperCase()).filter(Boolean)).size);
  }
  for (const row of rows) {
    deploymentModel(row);
    purchaseCategory(row);
    productEdition(row);
    productEnvironment(row);
    const searchable = searchValue(row);
    if (!searchTokenCache.has(row)) searchTokenCache.set(row, wordTokens(searchable));
  }
  literalFacetValues(rows);
}

export function suggestCatalogFilters(
  rows: InstanaPriceRow[],
  productQuery: string,
  originalQuery = productQuery
): Partial<Record<CatalogFacetKey, string>> {
  const index = catalogTermIndex(rows);
  const suggestions: Partial<Record<CatalogFacetKey, string>> = {};
  const queries: Partial<Record<CatalogFacetKey, string[]>> = {
    productTradename: [productQuery, originalQuery],
    productEdition: [originalQuery],
    productName: [productQuery, originalQuery],
    chargeUnit: [originalQuery],
    environment: [originalQuery],
    softwareBrand: [originalQuery],
    partType: [originalQuery],
    priceCoverage: [originalQuery]
  };
  for (const key of indexedFacetKeys) {
    for (const query of queries[key] ?? []) {
      const normalizedQuery = normalizedTerm(query);
      if (!normalizedQuery) continue;
      const exact = index.exact[key].get(normalizedQuery);
      if (exact) {
        suggestions[key] = exact;
        break;
      }
      const contained = index.ordered[key].find((value) => {
        const normalizedValue = normalizedTerm(value);
        const requiresWholeValue = key === 'softwareBrand' || key === 'partType' || key === 'priceCoverage' || key === 'environment';
        return normalizedValue.length >= 3 && (key === 'chargeUnit'
          ? normalizedValue.length >= 8 && containsWholeValue(query, value)
          : requiresWholeValue ? containsWholeValue(query, value) : normalizedQuery.includes(normalizedValue));
      });
      if (contained) {
        suggestions[key] = contained;
        break;
      }
      if (advancedFuzzyFacetKeys.has(key) && !(key === 'environment' && /[\u3400-\u9fff]|prod/i.test(query))) {
        const fuzzy = fuzzyFacetSuggestion(query, index.ordered[key]);
        if (fuzzy) {
          suggestions[key] = fuzzy;
          break;
        }
      }
    }
  }
  return suggestions;
}

function consumeRules(
  working: string,
  rules: SemanticRule[],
  onMatch: (rule: SemanticRule, matchedTerms: string[]) => void
): string {
  for (const rule of rules) {
    rule.pattern.lastIndex = 0;
    const matchedTerms = working.match(rule.pattern) ?? [];
    if (!matchedTerms.length) continue;
    rule.pattern.lastIndex = 0;
    working = working.replace(rule.pattern, rule.key === 'productAlias' ? ` ${rule.value} ` : ' ');
    onMatch(rule, matchedTerms);
  }
  return working;
}

function querySegmentForValue(query: string, value: string): string | undefined {
  const directIndex = query.toLocaleLowerCase().indexOf(value.toLocaleLowerCase());
  if (directIndex >= 0) return query.slice(directIndex, directIndex + value.length);
  const target = normalizedTerm(value);
  for (let start = 0; start < query.length; start += 1) {
    for (let end = start + 1; end <= query.length; end += 1) {
      const candidate = query.slice(start, end);
      if (normalizedTerm(candidate) === target) return candidate;
    }
  }
  return undefined;
}

const literalFacetCache = new WeakMap<InstanaPriceRow[], Map<CatalogFacetKey, string[]>>();
function literalFacetValues(rows: InstanaPriceRow[]) {
  let index = literalFacetCache.get(rows);
  if (!index) {
    index = new Map(catalogFacetDefinitions.map(({ key }) => [key,
      [...new Set(rows.map(row => facetValueReaders[key](row).trim()).filter(Boolean))].sort((a, b) => b.length - a.length)
    ]));
    literalFacetCache.set(rows, index);
  }
  return index;
}
const escapePattern = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const literalKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const fieldAliases: Partial<Record<CatalogFacetKey, string[]>> = {
  deploymentModel: ['部屬方式'], purchaseCategory: ['購買方式'], chargeUnit: ['計價單位', '授權單位'],
  productEdition: ['版本', 'Edition'], productName: ['產品名稱', '型號'], productTradename: ['產品家族'],
  partType: ['料號類型', '授權類型'], softwareBrand: ['產品分類']
};

const productFragmentCache = new WeakMap<InstanaPriceRow[], Map<string, Set<string>>>();
function resolveLiteralProductFragment(rows: InstanaPriceRow[], query: string): string | undefined {
  const fragment = query.trim().toLocaleLowerCase();
  if (!/^[a-z]{4,}$/.test(fragment)) return undefined;
  // Explicit field values and purchase/environment words retain their meaning.
  if ([...deploymentRules,...environmentRules,...purchaseRules,...chargeRules,...billingRules].some(rule => {
    rule.pattern.lastIndex=0; return rule.pattern.test(fragment);
  })) return undefined;
  const values=literalFacetValues(rows);
  if(catalogFacetDefinitions.some(({key})=>key!=='productName'&&key!=='productTradename'&&
    values.get(key)!.some(value=>wordTokens(value).some(token=>token.startsWith(fragment))))) return undefined;
  let index=productFragmentCache.get(rows);
  if(!index){
    index=new Map();
    for(const row of rows){
      const family=row.product_tradename.trim();
      if(!family)continue;
      for(const token of new Set(wordTokens(`${family} ${row.product_name}`))){
        if(token.length<4)continue;
        const families=index.get(token)??new Set<string>();families.add(family);index.set(token,families);
      }
    }
    productFragmentCache.set(rows,index);
  }
  const families=new Set<string>();
  for(const [token,targets] of index)if(token.startsWith(fragment))for(const family of targets)families.add(family);
  return families.size===1?[...families][0]:undefined;
}

// Consume complete source values before linguistic aliases. This index is rebuilt
// for each newly loaded row array, including previously unseen products and units.
function parseSemanticQuery(rows: InstanaPriceRow[], query: string, filters: Partial<Record<CatalogFacetKey, string>>): SemanticQuery {
  if (!query.trim()) return parseLegacySemanticQuery(rows, '', filters);
  const index = literalFacetValues(rows);
  const extracted: Partial<Record<CatalogFacetKey, string>> = {};
  const terms: Partial<Record<CatalogFacetKey, string[]>> = {};
  let working = query;
  const remember = (key: CatalogFacetKey, value: string, term: string) => {
    extracted[key] = value;
    (terms[key] ??= []).push(term);
    working = working.replace(term, ' ').trim();
  };
  const fieldOrder = [...catalogFacetDefinitions].sort((a,b) => (a.key==='productName'?-2:a.key==='productTradename'?-1:0)-(b.key==='productName'?-2:b.key==='productTradename'?-1:0));
  for (const { key, label } of fieldOrder) {
    const labels = [...new Set([label, ...(fieldAliases[key] ?? [])])].sort((a,b) => b.length-a.length);
    const pattern = new RegExp(`(?:^|\\s|[，,；;])(${labels.map(escapePattern).join('|')})[：:\\s]+`, 'iu');
    const match = pattern.exec(working);
    if (!match) continue;
    const rest = working.slice(match.index + match[0].length);
    const candidates = index.get(key)!.filter(v => literalKey(rest).startsWith(literalKey(v)) &&
      (!/[a-z0-9]/i.test(rest[v.length] ?? '') || !/[a-z0-9]$/i.test(v)));
    const value = candidates.find(v=>rest.startsWith(v)) ?? candidates[0];
    if (value) {
      const valuePattern = new RegExp(`^${escapePattern(value).replace(/\s+/g, '\\s+')}`, 'iu');
      const segment = rest.match(valuePattern)?.[0];
      if (segment) remember(key, value, match[0] + segment);
    } else if (/[\u3400-\u9fff]/u.test(match[1])) {
      // Let aliases such as 地端／續約 resolve after consuming the field label.
      (terms[key] ??= []).push(match[0].trim());
      working = working.replace(match[0], ' ');
    }
  }
  // Entire literal values never get split into e.g. Virtual edition + VPC.
  const rawOrder: CatalogFacetKey[] = ['chargeUnit', 'environment', 'deploymentModel', 'purchaseCategory', 'productEdition', 'priceCoverage', 'partType', 'softwareBrand', 'productPlatform', 'platform'];
  const rawText = working.trim();
  const ambiguousKeys = rawOrder.filter(key=>index.get(key)!.some(v=>literalKey(v)===literalKey(rawText)));
  for (const key of rawOrder) {
    if (key === 'softwareBrand' && productAliasRules.some(rule => { rule.pattern.lastIndex=0; return rule.pattern.test(working); })) continue;
    const values = index.get(key)!;
    const value = values.find(v => v === working.trim()) ?? values.find(v => literalKey(v) === literalKey(working));
    if (value) { remember(key, value, working); break; }
  }
  // Protect complete product names while finding a unit in combined input.
  let unprotected = working;
  for (const key of ['productName', 'productTradename'] as const) {
    for (const value of index.get(key)!) {
      if (value.length >= 4 && containsWholeValue(unprotected, value))
        unprotected = unprotected.replace(new RegExp(escapePattern(value), 'giu'), match => ' '.repeat(match.length));
    }
  }
  if (!extracted.chargeUnit) {
    const value = index.get('chargeUnit')!.find(v => v.length >= 3 && containsWholeValue(unprotected, v));
    if (value) {
      const segment = working.match(new RegExp(`(?:\\b\\d[\\d,.]*\\s+)?${escapePattern(value)}`, 'iu'))?.[0];
      if (segment) remember('chargeUnit', value, segment);
    }
  }
  const semantic = parseLegacySemanticQuery(rows, working, { ...extracted, ...filters });
  if (rawText && ambiguousKeys.length>1) {
    const labels = ambiguousKeys.map(key=>catalogFacetDefinitions.find(d=>d.key===key)!.label);
    semantic.notices = [`「${rawText}」同時是${labels.join('、')}的值，目前依${labels[0]}查詢；可輸入「${labels[1]} ${rawText}」指定其他欄位。`];
  }
  semantic.literalFacets = {};
  for (const [key, value] of Object.entries(extracted) as [CatalogFacetKey, string][]) {
    const applied = !clean(filters[key]);
    if (applied) {
      semantic.exactFacets[key] = value;
      semantic.suggestedFilters[key] = value;
      semantic.literalFacets[key] = value;
    }
    semantic.recognized.push({key, label: catalogFacetDefinitions.find(d=>d.key===key)!.label, value, applied});
  }
  for (const [key, values] of Object.entries(terms) as [CatalogFacetKey, string[]][])
    semantic.removableTerms[key] = [...new Set([...(semantic.removableTerms[key] ?? []), ...values])];
  return semantic;
}

function parseLegacySemanticQuery(rows: InstanaPriceRow[], query: string, filters: Partial<Record<CatalogFacetKey, string>>): SemanticQuery {
  const preSuggestions = suggestCatalogFilters(rows, query, query);
  const fragmentFamily=resolveLiteralProductFragment(rows,query);
  if(fragmentFamily){
    preSuggestions.productTradename=fragmentFamily;
    delete preSuggestions.productName;
    delete preSuggestions.softwareBrand;
    delete preSuggestions.partType;
  }
  if (preSuggestions.productName) {
    const relatedFamilies = catalogTermIndex(rows).familiesByProductName.get(normalizedTerm(preSuggestions.productName)) ?? [];
    const currentFamilyIsRelated = Boolean(preSuggestions.productTradename && relatedFamilies.includes(preSuggestions.productTradename));
    const familyIsMoreSpecific = Boolean(
      preSuggestions.productTradename
      && !currentFamilyIsRelated
      && normalizedTerm(preSuggestions.productTradename).length >= normalizedTerm(preSuggestions.productName).length
    );
    if (familyIsMoreSpecific) delete preSuggestions.productName;
    else if (relatedFamilies.length === 1) preSuggestions.productTradename = relatedFamilies[0];
    else if (preSuggestions.productTradename && !currentFamilyIsRelated) delete preSuggestions.productTradename;
  }
  const chargeOnly = Boolean(preSuggestions.chargeUnit && normalizedTerm(query) === normalizedTerm(preSuggestions.chargeUnit));
  const editionOnly = Boolean(preSuggestions.productEdition && normalizedTerm(query) === normalizedTerm(preSuggestions.productEdition));
  if (chargeOnly || editionOnly) {
    delete preSuggestions.productTradename;
    delete preSuggestions.productName;
  }
  let working = query;
  // An advanced value can legitimately contain a product alias (for example the
  // IBM product category "Watson") or a deployment word ("Cloud"). When the
  // user names the field, protect that value from every semantic rule and remove
  // it only in the advanced-facet pass below.
  const protectedAdvancedTerms: Array<[CatalogFacetKey, string, string]> = [];
  for (const key of advancedFuzzyFacetKeys) {
    const value = preSuggestions[key];
    const labelPattern = advancedFieldLabelPatterns[key];
    if (!value || !labelPattern) continue;
    labelPattern.lastIndex = 0;
    if (!labelPattern.test(query)) continue;
    const segment = querySegmentForValue(working, value);
    if (!segment) continue;
    const token = `ZXQFTOKEN${protectedAdvancedTerms.length}ZX`;
    working = working.replace(segment, token);
    protectedAdvancedTerms.push([key, token, segment]);
  }
  const protectedValues = [preSuggestions.productName, preSuggestions.productTradename]
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => b.length - a.length);
  const protectedTerms: Array<[string, string]> = [];
  for (const value of protectedValues) {
    const pattern = new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
    if (!pattern.test(working)) continue;
    const token = `ZXCATALOGTOKEN${protectedTerms.length}ZX`;
    working = working.replace(pattern, token);
    protectedTerms.push([token, value]);
  }
  if (preSuggestions.chargeUnit) {
    const chargePattern = new RegExp(preSuggestions.chargeUnit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
    working = working.replace(chargePattern, ' ');
  }
  const recognized: CatalogRecognizedCondition[] = [];
  const deployments = new Set<string>();
  const purchases = new Set<string>();
  const chargeMatchers: RegExp[] = [];
  const billingMatchers: RegExp[] = [];
  const suggestedFilters: Partial<Record<CatalogFacetKey, string>> = {};
  const exactFacets: Partial<Record<CatalogFacetKey, string>> = {};
  const removableTerms: Partial<Record<CatalogFacetKey, string[]>> = {};
  const rememberTerms = (key: CatalogFacetKey, terms: string[]) => {
    const values = [...new Set([...(removableTerms[key] ?? []), ...terms.map((term) => term.trim()).filter(Boolean)])];
    if (values.length) removableTerms[key] = values;
  };

  working = consumeRules(working, productAliasRules, (rule, terms) => {
    rememberTerms('productTradename', terms);
    rememberTerms('productName', terms);
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied: true });
  });
  working = consumeRules(working, deploymentRules, (rule, terms) => {
    rememberTerms('deploymentModel', terms);
    const applied = !clean(filters.deploymentModel);
    if (applied) {
      rule.categories?.forEach((value) => deployments.add(value));
      suggestedFilters.deploymentModel = rule.value;
    }
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied });
  });
  let environmentResolved = false;
  working = consumeRules(working, environmentRules, (rule, terms) => {
    rememberTerms('environment', terms);
    if (environmentResolved) return;
    const applied = !clean(filters.environment);
    if (applied) suggestedFilters.environment = rule.value;
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied });
    environmentResolved = true;
  });
  working = consumeRules(working, purchaseRules, (rule, terms) => {
    rememberTerms('purchaseCategory', terms);
    const applied = !clean(filters.purchaseCategory);
    if (applied) {
      rule.categories?.forEach((value) => purchases.add(value));
      if (rule.categories?.length === 1) suggestedFilters.purchaseCategory = rule.value;
    }
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied });
  });
  working = consumeRules(working, chargeRules, (rule, terms) => {
    rememberTerms('chargeUnit', terms);
    const applied = !clean(filters.chargeUnit);
    if (applied && rule.matcher) chargeMatchers.push(rule.matcher);
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied });
  });
  working = consumeRules(working, billingRules, (rule, terms) => {
    rememberTerms('priceCoverage', terms);
    const applied = !clean(filters.priceCoverage);
    if (applied && rule.matcher) billingMatchers.push(rule.matcher);
    recognized.push({ key: rule.key, label: rule.label, value: rule.value, applied });
  });

  for (const key of ['productEdition', 'chargeUnit', ...advancedFuzzyFacetKeys] as CatalogFacetKey[]) {
    const explicitlyNamedAdvanced = protectedAdvancedTerms.some(([protectedKey]) => protectedKey === key);
    if (!explicitlyNamedAdvanced && recognized.some((condition) => condition.key === 'productAlias') && (key === 'softwareBrand' || key === 'partType')) continue;
    const value = preSuggestions[key];
    if (!value) continue;
    const protectedAdvanced = protectedAdvancedTerms.find(([protectedKey]) => protectedKey === key);
    if (protectedAdvanced) working = working.replace(protectedAdvanced[1], ' ');
    const directSegment = protectedAdvanced?.[2] ?? querySegmentForValue(working, value);
    const matchedTerms = directSegment ? [directSegment] : fuzzyMatchedTerms(working, value);
    for (const term of matchedTerms) {
      working = working.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), ' ');
    }
    const labelTerms: string[] = [];
    const labelPattern = advancedFieldLabelPatterns[key];
    if (labelPattern) {
      labelPattern.lastIndex = 0;
      working = working.replace(labelPattern, (term) => {
        labelTerms.push(term);
        return ' ';
      });
    }
    rememberTerms(key, [...matchedTerms, ...labelTerms]);
  }

  for (const [token, value] of protectedTerms) working = working.replace(token, value);
  let productQuery = working.replace(/[，,。；;：:、|/]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/[\p{L}\p{N}]/u.test(productQuery)) productQuery = '';
  Object.assign(suggestedFilters, suggestCatalogFilters(rows, productQuery, query), preSuggestions);
  // A deployment/purchase word such as SaaS is not an explicit part type.
  // Fuzzy advanced-field matches must not silently narrow a semantic query.
  if (recognized.length) {
    for (const key of ['partType', 'softwareBrand'] as const) {
      const value = suggestedFilters[key];
      if (value && !containsWholeValue(query, value)
        && !protectedAdvancedTerms.some(([field]) => field === key)) {
        delete suggestedFilters[key];
      }
    }
  }
  const remainingFragmentFamily=resolveLiteralProductFragment(rows,productQuery);
  if(remainingFragmentFamily){
    suggestedFilters.productTradename=remainingFragmentFamily;
    delete suggestedFilters.productName;
  }
  // Deployment-only phrases (including the common SASS misspelling) must not
  // leak into product family/name suggestions computed from the raw query.
  let fuzzyFamilyResolved = false;
  if (!productQuery) {
    delete suggestedFilters.productTradename;
    delete suggestedFilters.productName;
  } else {
    const index = catalogTermIndex(rows);
    if (!suggestedFilters.productTradename && !suggestedFilters.productName) {
      const family = resolveCatalogProductFamily(rows, productQuery);
      if (family) {
        suggestedFilters.productTradename = family;
        fuzzyFamilyResolved = true;
      }
    }
  }
  if (suggestedFilters.productName && suggestedFilters.productTradename) {
    const relatedFamilies = catalogTermIndex(rows).familiesByProductName.get(normalizedTerm(suggestedFilters.productName)) ?? [];
    if (!relatedFamilies.includes(suggestedFilters.productTradename)) {
      if (fuzzyFamilyResolved || normalizedTerm(suggestedFilters.productTradename).length >= normalizedTerm(suggestedFilters.productName).length) {
        delete suggestedFilters.productName;
      } else if (relatedFamilies.length === 1) {
        suggestedFilters.productTradename = relatedFamilies[0];
      } else {
        delete suggestedFilters.productTradename;
      }
    }
  }
  const productAliasApplied = recognized.some((condition) => condition.key === 'productAlias');
  const aliasExpanded = productAliasApplied && normalizedTerm(query) !== normalizedTerm(productQuery);
  if (productAliasApplied) {
    if (aliasExpanded) delete suggestedFilters.productName;
    if (!protectedAdvancedTerms.some(([key]) => key === 'softwareBrand')) delete suggestedFilters.softwareBrand;
    if (!protectedAdvancedTerms.some(([key]) => key === 'partType')) delete suggestedFilters.partType;
  }
  if (chargeOnly || editionOnly) {
    delete suggestedFilters.productTradename;
    delete suggestedFilters.productName;
  }
  for (const [key, value] of Object.entries(suggestedFilters) as [CatalogFacetKey, string][]) {
    let segment = querySegmentForValue(query, value);
    if (segment && key === 'productEdition') {
      const start = query.toLocaleLowerCase().indexOf(segment.toLocaleLowerCase());
      const suffix = query.slice(start + segment.length).match(/^\s+(?:edition|edt|ed)\b/i)?.[0] ?? '';
      segment += suffix;
    }
    if (segment) rememberTerms(key, [segment]);
  }
  let removableProductTerm = query;
  for (const key of ['deploymentModel', 'purchaseCategory', 'chargeUnit', 'productEdition', 'environment', 'priceCoverage'] as CatalogFacetKey[]) {
    for (const term of removableTerms[key] ?? []) {
      removableProductTerm = removableProductTerm.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu'), ' ');
    }
  }
  removableProductTerm = removableProductTerm.replace(/[\s，,。；;：:、|/+-]+/g, ' ').trim();
  if (removableProductTerm) {
    rememberTerms('productTradename', [removableProductTerm]);
    rememberTerms('productName', [removableProductTerm]);
  }
  for (const key of indexedFacetKeys) {
    if (!clean(filters[key]) && suggestedFilters[key]) exactFacets[key] = suggestedFilters[key];
  }
  return {
    productQuery,
    deployments,
    purchases,
    chargeMatchers,
    billingMatchers,
    recognized,
    suggestedFilters,
    exactFacets,
    removableTerms,
    fuzzyProductFamily: fuzzyFamilyResolved ? suggestedFilters.productTradename : undefined
  };
}

export function interpretCatalogInput(
  rows: InstanaPriceRow[],
  query: string,
  filters: Partial<Record<CatalogFacetKey, string>> = {}
): CatalogQueryInterpretation {
  const cleanedQuery = clean(query);
  const products = exactProductRows(rows);
  const exact = products.get(`literal-case:${cleanedQuery}`) ?? products.get(`literal:${literalKey(cleanedQuery)}`);
  if (exact?.value) {
    const suggestedFilters: Partial<Record<CatalogFacetKey,string>> = {};
    if (exact.rows.every(row => facetValueReaders[exact.key](row).trim() === exact.value)) suggestedFilters[exact.key] = exact.value;
    const families = [...new Set(exact.rows.map(row=>row.product_tradename.trim()).filter(Boolean))];
    if (families.length===1) suggestedFilters.productTradename=families[0];
    return {originalQuery:cleanedQuery,productQuery:cleanedQuery,recognized:[],suggestedFilters,removableTerms:{[exact.key]:[cleanedQuery]}};
  }
  const semantic = parseSemanticQuery(rows, cleanedQuery, filters);
  return {originalQuery:cleanedQuery,productQuery:semantic.productQuery,recognized:semantic.recognized,suggestedFilters:semantic.suggestedFilters,removableTerms:semantic.removableTerms};
}

function matchesSemantic(row: InstanaPriceRow, semantic: SemanticQuery, ignoredFacet?: CatalogFacetKey): boolean {
  for (const { key } of catalogFacetDefinitions) {
    if (key !== ignoredFacet && semantic.exactFacets[key] && facetValueReaders[key](row).trim() !== semantic.exactFacets[key]) return false;
  }
  if (ignoredFacet !== 'deploymentModel' && semantic.deployments.size && !semantic.deployments.has(deploymentModel(row))) return false;
  if (ignoredFacet !== 'purchaseCategory' && semantic.purchases.size && !matchesPurchase(row, semantic.purchases)) return false;
  let rowText = semanticTextCache.get(row);
  if (rowText === undefined) {
    rowText = [
      row.charge_unit,
      row.part_type,
      row.part_description,
      row.price_coverage,
      row.monthly_billing === 'Y' ? 'monthly per month' : '',
      row.annual_billing === 'Y' ? 'annual per annum' : ''
    ].filter(Boolean).join(' ');
    semanticTextCache.set(row, rowText);
  }
  if (ignoredFacet !== 'chargeUnit' && semantic.chargeMatchers.length && !semantic.chargeMatchers.some((matcher) => matcher.test(rowText))) return false;
  if (ignoredFacet !== 'priceCoverage' && semantic.billingMatchers.length && !semantic.billingMatchers.some((matcher) => matcher.test(rowText))) return false;
  return true;
}

function matchesQuery(row: InstanaPriceRow, query: string): boolean {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const haystack = searchValue(row);
  return terms.every((term) => haystack.includes(term));
}

function wordTokens(value: string): string[] {
  return value.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function editDistance(left: string, right: string, limit: number): number {
  if (Math.abs(left.length - right.length) > limit) return limit + 1;
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    let rowMinimum = current[0];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitution = previous[rightIndex - 1] + (left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1);
      current[rightIndex] = Math.min(previous[rightIndex] + 1, current[rightIndex - 1] + 1, substitution);
      rowMinimum = Math.min(rowMinimum, current[rightIndex]);
    }
    if (rowMinimum > limit) return limit + 1;
    previous = current;
  }
  return previous[right.length];
}

function fuzzyTermMatches(term: string, candidate: string): boolean {
  if (candidate.includes(term) || term.includes(candidate)) return Math.min(term.length, candidate.length) >= 4;
  if (isSingleAdjacentTransposition(term, candidate)) return true;
  const limit = term.length >= 9 ? 2 : term.length >= 3 ? 1 : 0;
  return limit > 0 && editDistance(term, candidate, limit) <= limit;
}

function matchesFuzzyQuery(row: InstanaPriceRow, query: string): boolean {
  const terms = wordTokens(query);
  if (!terms.length) return true;
  let candidates = searchTokenCache.get(row);
  if (!candidates) {
    candidates = wordTokens(searchValue(row));
    searchTokenCache.set(row, candidates);
  }
  return terms.every((term) => candidates.some((candidate) => fuzzyTermMatches(term, candidate)));
}

function queryRelevance(row: InstanaPriceRow, query: string): number {
  const normalizedQuery = normalizedTerm(query);
  if (!normalizedQuery) return 0;
  const part = normalizedTerm(row.part_number);
  const productName = normalizedTerm(row.product_name ?? '');
  const family = normalizedTerm(row.product_tradename ?? '');
  const description = normalizedTerm(row.part_description ?? '');
  if (part === normalizedQuery) return 10_000;
  if (productName === normalizedQuery) return 9_000;
  if (family === normalizedQuery) return 8_500;
  if (productName.startsWith(normalizedQuery)) return 7_500 - Math.min(500, productName.length - normalizedQuery.length);
  if (family.startsWith(normalizedQuery)) return 7_000 - Math.min(500, family.length - normalizedQuery.length);
  if (productName.includes(normalizedQuery)) return 6_000;
  if (family.includes(normalizedQuery)) return 5_500;
  if (description.includes(normalizedQuery)) return 4_000;
  const queryTerms = wordTokens(query);
  const productTerms = wordTokens(`${row.product_name ?? ''} ${row.product_tradename ?? ''}`);
  const fuzzyMatches = queryTerms.filter((term) => productTerms.some((candidate) => fuzzyTermMatches(term, candidate))).length;
  return fuzzyMatches ? 2_000 + fuzzyMatches * 100 : 0;
}

function failedFacetKeys(
  row: InstanaPriceRow,
  semantic: SemanticQuery,
  filters: Partial<Record<CatalogFacetKey, string>>
): Set<CatalogFacetKey> {
  const failed = new Set<CatalogFacetKey>();
  for (const { key } of catalogFacetDefinitions) {
    if (semantic.exactFacets[key] && facetValueReaders[key](row).trim() !== semantic.exactFacets[key]) failed.add(key);
  }
  if (semantic.deployments.size && !semantic.deployments.has(deploymentModel(row))) failed.add('deploymentModel');
  if (semantic.purchases.size && !matchesPurchase(row, semantic.purchases)) failed.add('purchaseCategory');

  let rowText: string | undefined;
  if (semantic.chargeMatchers.length || semantic.billingMatchers.length) {
    rowText = semanticTextCache.get(row);
    if (rowText === undefined) {
      rowText = [
        row.charge_unit,
        row.part_type,
        row.part_description,
        row.price_coverage,
        row.monthly_billing === 'Y' ? 'monthly per month' : '',
        row.annual_billing === 'Y' ? 'annual per annum' : ''
      ].filter(Boolean).join(' ');
      semanticTextCache.set(row, rowText);
    }
  }
  if (semantic.chargeMatchers.length && !semantic.chargeMatchers.some((matcher) => matcher.test(rowText!))) failed.add('chargeUnit');
  if (semantic.billingMatchers.length && !semantic.billingMatchers.some((matcher) => matcher.test(rowText!))) failed.add('priceCoverage');

  for (const { key } of catalogFacetDefinitions) {
    const selected = clean(filters[key]);
    const expected = key === 'platform' && selected === '__unclassified__' ? '' : selected;
    if (selected && facetValueReaders[key](row).trim() !== expected) failed.add(key);
  }
  return failed;
}

function facetOptionsFromParts(partsByValue: Map<string, Set<string>>): CatalogFacetOption[] {
  return [...partsByValue.entries()]
    .map(([value, parts]) => ({ value, count: parts.size }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'zh-Hant'));
}

function finitePrice(row: InstanaPriceRow, priceLevel: PriceLevel): number | null {
  const value = Number.parseFloat(String(row[priceLevel] ?? '').replace(/,/g, ''));
  return Number.isFinite(value) ? value : null;
}

function positiveNumber(value: string | undefined, fallback: number | null): number | null {
  const parsed = Number.parseFloat(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function billingOptions(row: InstanaPriceRow): CatalogBillingOption[] {
  const fields: Array<[keyof InstanaPriceRow, CatalogBillingOption]> = [
    ['upfront_billing', 'upfront'],
    ['monthly_billing', 'monthly'],
    ['quarterly_billing', 'quarterly'],
    ['annual_billing', 'annual'],
    ['event_billing', 'event']
  ];
  return fields.filter(([key]) => /^y(es)?$/i.test(row[key]?.trim() ?? '')).map(([, option]) => option);
}

export function catalogItemFromRows(rows: InstanaPriceRow[], priceLevel: PriceLevel): CatalogItem {
  const row = rows[0];
  const prices = rows.map((candidate) => finitePrice(candidate, priceLevel)).filter((value): value is number => value !== null);
  return {
    partNumber: row.part_number.trim(),
    orderCount: orderFrequency[normalizePartNumber(row.part_number)] ?? 0,
    frequentlyOrdered: (orderFrequency[normalizePartNumber(row.part_number)] ?? 0) > 0,
    dealRegistrationCode: row.dealRegistrationCode ?? '',
    brandDescription: row.brandDescription ?? '',
    platform: row.platform ?? '',
    licenseType: catalogLicenseType(row),
    description: row.part_description?.trim() ?? '',
    softwareBrand: row.software_brand?.trim() ?? '',
    productTradename: row.product_tradename?.trim() ?? '',
    productEdition: productEdition(row),
    productName: row.product_name?.trim() ?? '',
    partType: row.part_type?.trim() ?? '',
    chargeUnit: row.charge_unit?.trim() ?? '',
    environment: productEnvironment(row),
    productPlatform: row.product_platform?.trim() ?? '',
    priceCoverage: row.price_coverage?.trim() ?? '',
    currency: row.iso_currncy_code?.trim() || 'USD',
    priceMin: prices.length ? Math.min(...prices) : null,
    priceMax: prices.length ? Math.max(...prices) : null,
    variantCount: rows.length,
    pricingVariants: rows.map((candidate, index) => ({
      id: `${candidate.part_number.trim().toUpperCase()}-${index}`,
      chargeUnit: candidate.charge_unit?.trim() || 'Not Applicable',
      chargeUnitQuantity: positiveNumber(candidate.charge_unit_qty, 1) ?? 1,
      tierModel: candidate.tier_model?.trim() ?? '',
      quantityTier: positiveNumber(candidate.quantity_tier, null),
      minimumOrderQuantity: positiveNumber(candidate.minimum_order_quantity, null),
      priceCoverage: candidate.price_coverage?.trim() ?? '',
      billingOptions: billingOptions(candidate),
      currency: candidate.iso_currncy_code?.trim() || 'USD',
      unitPrice: finitePrice(candidate, priceLevel),
      sourceFile: candidate.__source_file ?? ''
    })),
    sourceFiles: [...new Set(rows.map((candidate) => candidate.__source_file ?? '').filter(Boolean))]
  };
}

const orderedRowIndex = new WeakMap<InstanaPriceRow[], {row: InstanaPriceRow; names: string[]}[]>();
function orderedRows(rows: InstanaPriceRow[]) {
  let index = orderedRowIndex.get(rows);
  if (!index) {
    const namesByPart: Record<string, string[]> = historyNames;
    index = rows.filter(row => orderFrequency[normalizePartNumber(row.part_number)] > 0).map(row => ({
      row, names: [row.product_name, row.product_tradename, ...(namesByPart[normalizePartNumber(row.part_number)] ?? [])]
        .filter(Boolean).map(name => ' ' + name.trim().toLowerCase())
    }));
    orderedRowIndex.set(rows, index);
  }
  return index;
}

export function searchCatalog(rows: InstanaPriceRow[], request: CatalogSearchRequest = {}): CatalogSearchResponse {
  const query = clean(request.query);
  const filters = request.filters ?? {};
  const priceLevel = request.priceLevel ?? 'srp_ref';
  const pageSize = Math.max(10, Math.min(100, Math.trunc(request.pageSize ?? 30)));
  const requestedPage = Math.max(1, Math.trunc(request.page ?? 1));
  const responseCache = searchResponseCache.get(rows) ?? new Map<string, CatalogSearchResponse>();
  if (!searchResponseCache.has(rows)) searchResponseCache.set(rows, responseCache);
  const cacheKey = searchRequestCacheKey(query, filters, priceLevel, requestedPage, pageSize);
  const cachedResponse = responseCache.get(cacheKey);
  if (cachedResponse) {
    responseCache.delete(cacheKey);
    responseCache.set(cacheKey, cachedResponse);
    return cachedResponse;
  }

  const normalizedPart = normalizePartNumber(query);
  const exactParts = partIndex(rows).get(normalizedPart) ?? (/^[A-Z]\d[A-Z0-9]{5}$/.test(normalizedPart) ? [] : undefined);
  const productIndex = exactProductRows(rows);
  const normalizedProduct = normalizedTerm(query);
  const exactProduct = exactParts ? undefined : productIndex.get(`literal-case:${query}`) ?? productIndex.get(`literal:${literalKey(query)}`) ?? productIndex.get(normalizedProduct);
  const literalFragmentFamily = !exactParts && !exactProduct ? resolveLiteralProductFragment(rows,query) : undefined;
  const typoProducts = !exactParts && !exactProduct && !literalFragmentFamily && normalizedProduct.length >= 5
    ? [...productIndex].filter(([value]) => !value.startsWith('literal') && Math.abs(value.length - normalizedProduct.length) <= 1
      && (isSingleAdjacentTransposition(value, normalizedProduct) || editDistance(value, normalizedProduct, 1) <= 1)).map(([, entry]) => entry)
    : [];
  const resolvedProduct = exactProduct ?? (typoProducts.length === 1 ? typoProducts[0] : undefined);
  const fragmentRows = !exactParts && !exactProduct && normalizedProduct.length >= 3
    ? rows.filter(row => [row.product_name, row.product_tradename].some(value =>
      (` ${value ?? ''}`).toLocaleLowerCase().includes(` ${query.toLocaleLowerCase()}`))) : [];
  const inferredFragmentFamily = fragmentRows.length
    ? literalFragmentFamily ?? resolveCatalogProductFamily(rows, query) : undefined;
  const isProductAlias = productAliasRules.some(rule => new RegExp(rule.pattern.source, rule.pattern.flags.replace('g', '')).test(query));
  const isExplicitCondition = [...deploymentRules, ...environmentRules, ...purchaseRules, ...chargeRules, ...billingRules]
    .some(rule => new RegExp(rule.pattern.source, rule.pattern.flags.replace('g', '')).exec(query)?.[0].toLocaleLowerCase() === query.toLocaleLowerCase());
  const useLiteralFragment = !isProductAlias && !isExplicitCondition && fragmentRows.length > 0 && (/\s/.test(query.trim())
    || (inferredFragmentFamily && fragmentRows.some(row => orderFrequency[normalizePartNumber(row.part_number)] > 0)
      && !rows.some(row => row.product_tradename === inferredFragmentFamily
        && orderFrequency[normalizePartNumber(row.part_number)] > 0)));
  const redHatLookup = productKey(query) === 'redhat';
  const redHatRows = redHatLookup ? rows.filter(row => isRedHatFamily(row.product_tradename) || isRedHatFamily(row.product_name)) : undefined;
  const productRows = redHatRows ?? exactProduct?.rows ?? (useLiteralFragment ? fragmentRows : undefined)
    ?? (typoProducts.length ? [...new Set(typoProducts.flatMap((entry) => entry.rows))] : undefined);
  const semantic: SemanticQuery = exactParts || productRows ? {
    productQuery: productRows ? query : '', deployments: new Set(), purchases: new Set(), chargeMatchers: [], billingMatchers: [],
    recognized: [], suggestedFilters: resolvedProduct?.value ? { [resolvedProduct.key]: resolvedProduct.value } : {}, exactFacets: {},
    removableTerms: resolvedProduct?.value ? { [resolvedProduct.key]: [query] } : {}
  } : parseSemanticQuery(rows, query, filters);
  const hasCriteria = Boolean(query || catalogFacetDefinitions.some(({ key }) => clean(filters[key])));
  const hasManualFilter = catalogFacetDefinitions.some(({ key }) => clean(filters[key]));
  const hasRecognizedTarget = semantic.recognized.length > 0
    || Object.entries(semantic.suggestedFilters).some(([key, value]) => clean(value)
      && !(key === 'productTradename' && value === semantic.fuzzyProductFamily));
  const skipBroadShortQuery = Boolean(
    semantic.productQuery
    && normalizedTerm(semantic.productQuery).length < 3
    && !hasManualFilter
    && !hasRecognizedTarget
  );
  const literalEntries = Object.entries(semantic.literalFacets ?? {}) as [CatalogFacetKey, string][];
  const literalMatches = (row: InstanaPriceRow) => literalEntries.every(([key,value]) => facetValueReaders[key](row).trim() === value);
  const exactQueryRows = exactParts ?? productRows ?? (skipBroadShortQuery ? [] : rows.filter((row) => literalMatches(row) && matchesQuery(row, semantic.productQuery)));
  const exactRowsMatchResolvedProduct = exactQueryRows.some((row) => matchesSemantic(row, semantic)
    && (!semantic.fuzzyProductFamily || facetValueReaders.productTradename(row).trim() === semantic.fuzzyProductFamily));
  let queryRows: InstanaPriceRow[];
  if (skipBroadShortQuery) queryRows = [];
  else if ((exactQueryRows.length && exactRowsMatchResolvedProduct) || !semantic.productQuery) queryRows = exactQueryRows;
  else {
    const fuzzyQueryRows = rows.filter((row) => literalMatches(row) && matchesFuzzyQuery(row, semantic.productQuery));
    const familyFuzzyRows = semantic.fuzzyProductFamily
      ? fuzzyQueryRows.filter((row) => facetValueReaders.productTradename(row).trim() === semantic.fuzzyProductFamily)
      : fuzzyQueryRows;
    queryRows = familyFuzzyRows.length
      ? familyFuzzyRows
      : semantic.fuzzyProductFamily
        ? rows.filter((row) => literalMatches(row) && facetValueReaders.productTradename(row).trim() === semantic.fuzzyProductFamily)
        : fuzzyQueryRows;
  }
  if (!queryRows.length && !exactParts && !isExplicitCondition && !literalEntries.length && productKey(query).length >= 3) {
    const key = productKey(query);
    queryRows = rows.filter(row => [row.product_name, row.product_tradename].some(name => productKey(name ?? '').includes(key)));
  }
  const matchedRows: InstanaPriceRow[] = [];
  const familyPartsByPlatform = new Map<string, Map<string, Set<string>>>();
  const facetParts = Object.fromEntries(catalogFacetDefinitions.map(({ key }) => [
    key,
    new Map<string, Set<string>>()
  ])) as Record<CatalogFacetKey, Map<string, Set<string>>>;
  for (const row of queryRows) {
    const failures = failedFacetKeys(row, semantic, filters);
    if (failures.size === 0) matchedRows.push(row);
    const part = row.part_number.trim().toUpperCase();
    if (!part) continue;
    // Platform and family are one UI field. Ignore both when generating its
    // alternatives, but respect every other failed facet and the query rows.
    if ([...failures].every((key) => key === 'platform' || key === 'productTradename')) {
      const family = facetValueReaders.productTradename(row).trim();
      const platform = row.platform || '__unclassified__';
      if (family) {
        const families = familyPartsByPlatform.get(platform) ?? new Map<string, Set<string>>();
        const parts = families.get(family) ?? new Set<string>();
        parts.add(part);
        families.set(family, parts);
        familyPartsByPlatform.set(platform, families);
      }
    }
    for (const { key } of catalogFacetDefinitions) {
      if (failures.size > 0 && !(failures.size === 1 && failures.has(key))) continue;
      const value = facetValueReaders[key](row).trim();
      if (!value) continue;
      const parts = facetParts[key].get(value) ?? new Set<string>();
      parts.add(part);
      facetParts[key].set(value, parts);
    }
  }
  const suggestUniqueMatchedValue = (key: CatalogFacetKey) => {
    if (clean(filters[key])) return;
    const values = [...new Set(matchedRows.map((row) => facetValueReaders[key](row).trim()).filter(Boolean))];
    if (values.length === 1) semantic.suggestedFilters[key] = values[0];
  };
  if (semantic.productQuery) {
    suggestUniqueMatchedValue('productTradename');
    suggestUniqueMatchedValue('productName');
  }
  const exactPartNumber = Boolean(exactParts && matchedRows.length);
  if (exactPartNumber) {
    for (const { key } of catalogFacetDefinitions) {
      suggestUniqueMatchedValue(key);
    }
    for (const { key } of catalogFacetDefinitions) semantic.removableTerms[key] = [query];
  }
  if (query && !filters.platform && matchedRows.length) {
    const family = semantic.suggestedFilters.productTradename;
    const familyRows = family ? matchedRows.filter((row) => row.product_tradename.trim() === family) : matchedRows;
    const platforms = [...new Set(familyRows.map((row) => row.platform).filter(Boolean))];
    if (platforms.length === 1) semantic.suggestedFilters.platform = platforms[0];
    else if (platforms.length === 0) semantic.suggestedFilters.platform = '__unclassified__';
  }
  if (semantic.recognized.some((condition) => condition.key === 'chargeUnit' && condition.applied)) {
    suggestUniqueMatchedValue('chargeUnit');
  }
  if (semantic.recognized.some((condition) => condition.key === 'billingTerm' && condition.applied)) {
    suggestUniqueMatchedValue('priceCoverage');
  }
  if (semantic.recognized.some(condition=>condition.key==='purchaseCategory'&&condition.applied))
    suggestUniqueMatchedValue('purchaseCategory');
  // A displayed automatic selection must describe every returned price row.
  // Ambiguous product names or incomplete metadata stay unselected.
  if (matchedRows.length) {
    for (const [key, value] of Object.entries(semantic.suggestedFilters) as [CatalogFacetKey, string][]) {
      const expected = key === 'platform' && value === '__unclassified__' ? '' : value;
      if (matchedRows.some(row => facetValueReaders[key](row).trim() !== expected)) delete semantic.suggestedFilters[key];
    }
  }
  // Product classification is display metadata, not a filter: missing metadata
  // on some parts must not erase the known classification or hide those parts.
  const productPlatforms = semantic.productQuery || exactPartNumber || filters.productTradename || filters.productName
    ? ['Data Platform', 'Automation Platform'].filter(platform => matchedRows.some(row => row.platform === platform))
    : [];
  const grouped = new Map<string, InstanaPriceRow[]>();
  for (const row of matchedRows) {
    const part = row.part_number.trim().toUpperCase();
    if (!part) continue;
    const variants = grouped.get(part) ?? [];
    variants.push(row);
    grouped.set(part, variants);
  }
  const scoredGroups = [...grouped.values()].map((rows) => ({
    rows,
    score: rows.reduce((best, row) => Math.max(best, queryRelevance(row, semantic.productQuery)), 0)
  }));
  // Only rank existing matches: history must never broaden explicit constraints.
  const requirementKeys: CatalogFacetKey[] = ['productTradename', 'deploymentModel', 'productName', 'purchaseCategory', 'chargeUnit', 'productEdition'];
  const completeRequirements = requirementKeys.every(key =>
    Boolean(clean(filters[key])) || facetParts[key].size <= 1
  );
  const frequentOrderPriority = hasCriteria && exactParts === undefined && !completeRequirements;
  scoredGroups.sort((a, b) => {
    if (frequentOrderPriority) {
      const countA = orderFrequency[normalizePartNumber(a.rows[0].part_number)] ?? 0;
      const countB = orderFrequency[normalizePartNumber(b.rows[0].part_number)] ?? 0;
      const difference = countB - countA;
      if (difference) return difference;
    }
    return b.score - a.score || a.rows[0].part_number.localeCompare(b.rows[0].part_number);
  });
  const groups = scoredGroups.map(({ rows }) => rows);
  const totalPages = Math.max(1, Math.ceil(groups.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, requestedPage));
  const facets = Object.fromEntries(catalogFacetDefinitions.map(({ key }) => [
    key,
    facetOptionsFromParts(facetParts[key])
  ])) as Record<CatalogFacetKey, CatalogFacetOption[]>;

  let totalUniqueParts = uniquePartCountCache.get(rows);
  if (totalUniqueParts === undefined) {
    totalUniqueParts = new Set(rows.map((row) => row.part_number.trim().toUpperCase()).filter(Boolean)).size;
    uniquePartCountCache.set(rows, totalUniqueParts);
  }

  const response: CatalogSearchResponse = {
    frequentOrderPriority,
    productFamilyGroups: ['Data Platform', 'Automation Platform', '__unclassified__']
      .filter((platform) => familyPartsByPlatform.has(platform))
      .map((platform) => ({ platform, label: platform === '__unclassified__' ? '其他／未分類' : platform, options: facetOptionsFromParts(familyPartsByPlatform.get(platform)!) })),
    totalRows: rows.length,
    totalUniqueParts,
    matchedRows: matchedRows.length,
    matchedUniqueParts: groups.length,
    page,
    pageSize,
    totalPages,
    priceLevel,
    facetDefinitions: catalogFacetDefinitions,
    facets,
    interpretation: {
      productPlatforms,
      originalQuery: query,
      productQuery: semantic.productQuery,
      recognized: semantic.recognized,
      suggestedFilters: semantic.suggestedFilters,
      removableTerms: semantic.removableTerms,
      notices: semantic.notices
    },
    items: hasCriteria
      ? groups.slice((page - 1) * pageSize, page * pageSize).map((variants) => catalogItemFromRows(variants, priceLevel))
      : []
  };
  // Product phrases may span families or use an older order-book name.
  // Preserve the original facet interpretation and enforce every manual filter.
  if (!exactParts && query.length >= 2 && (!isExplicitCondition || exactProduct)
      && !requirementKeys.every(key => clean(filters[key]))) {
    const related = new Map<string, InstanaPriceRow[]>();
    const needle = ' ' + query.toLowerCase();
    for (const {row,names} of orderedRows(rows)) {
      const part = normalizePartNumber(row.part_number);
      if (grouped.has(part) || !names.some(name => name.includes(needle))) continue;
      if (Object.entries(filters).some(([key,value]) => value &&
          (facetValueReaders[key as CatalogFacetKey](row).trim() || (key === 'platform' ? '__unclassified__' : '')) !== value)) continue;
      const variants = related.get(part) ?? [];
      variants.push(row);
      related.set(part, variants);
    }
    if (related.size) {
      const combined = [...groups,...related.values()].sort((a,b) =>
        (orderFrequency[normalizePartNumber(b[0].part_number)] ?? 0) -
        (orderFrequency[normalizePartNumber(a[0].part_number)] ?? 0));
      const totalPages = Math.ceil(combined.length / pageSize);
      const page = Math.max(1,Math.min(requestedPage,totalPages));
      response.displayPage = {page,totalPages,parts:combined.length,
        rows:matchedRows.length+[...related.values()].reduce((sum,group)=>sum+group.length,0),
        items:combined.slice((page-1)*pageSize,page*pageSize).map(group=>catalogItemFromRows(group,priceLevel))};
      response.relatedOrderedItems = [...related.values()].map(group=>catalogItemFromRows(group,priceLevel));
    }
  }
  responseCache.set(cacheKey, response);
  while (responseCache.size > maxCachedSearches) {
    const oldestKey = responseCache.keys().next().value as string | undefined;
    if (oldestKey === undefined) break;
    responseCache.delete(oldestKey);
  }
  return response;
}
