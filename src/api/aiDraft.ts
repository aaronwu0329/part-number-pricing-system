export const aiFields = ['product','model','deploymentModel','environment','purchaseCategory','productEdition'] as const;
export type AiField = typeof aiFields[number];
export type AiDraft = Record<AiField,string>;
export const emptyDraft: AiDraft = {product:'',model:'',deploymentModel:'',environment:'',purchaseCategory:'',productEdition:''};
export const aiLabels: AiDraft = {product:'產品關鍵字',model:'型號關鍵字',deploymentModel:'部署方式',environment:'安裝環境',purchaseCategory:'購買需求',productEdition:'版本'};
