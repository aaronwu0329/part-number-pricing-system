import type { RequestHandler } from 'express';
import ExcelJS from 'exceljs';
import type { buildPerpetualIndex } from './perpetualIndex';
import type { PriceLevel } from '../src/lib/types';
import { calculateCatalogPrice } from '../src/lib/catalogPricing';
import { amounts, makeQuote, type QuoteLine, type Terms } from '../src/lib/sqoPricing';

interface Selection {
  partNumber: string; priceLevel: PriceLevel; quantity: number; chargeUnit: string; priceCoverage: string; terms: Terms;
}
function quoteSelection(index: ReturnType<typeof buildPerpetualIndex>, s: Selection, currency: string) {
  if (!s || !/^(srp_ref|svp_(bl|[d-j]|ed|gv))$/.test(s.priceLevel) || !s.terms ||
      !['license','renewal','reinstatement'].includes(s.terms.scenario) ||
      typeof s.terms.support !== 'boolean' || typeof s.terms.partialApproved !== 'boolean' ||
      typeof s.terms.discount !== 'string' || typeof s.terms.margin !== 'string') throw Error('估價條件不完整。');
  const item = index.item(s.partNumber, s.priceLevel);
  if (!item || item.currency !== currency) throw Error('目錄中的料號或幣別已變更。');
  const variants = item.pricingVariants.filter(v => v.chargeUnit === s.chargeUnit && (!s.priceCoverage || v.priceCoverage === s.priceCoverage));
  const base = calculateCatalogPrice(variants, s.quantity, s.chargeUnit);
  const quote = makeQuote(item, s.quantity, base, index.lookup(s.partNumber, s.priceLevel), s.terms);
  if (quote.error) throw Error(quote.error);
  return quote.lines;
}

export function workbookOrder(lines: QuoteLine[]): QuoteLine[] {
  const partial = lines.findIndex(line => line.months != null && line.months < 12);
  if (lines[0]?.months !== 12 || partial < 2) return lines;
  return [lines[0], lines[partial], ...lines.slice(1, partial), ...lines.slice(partial + 1)];
}



export function exportSqo(currentIndex: () => ReturnType<typeof buildPerpetualIndex>): RequestHandler {

  return async (request, response) => {
    const { currency, lines, format = 'xlsx' } = request.body ?? {};
    if (format !== 'xlsx' || typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency) ||
        !Array.isArray(lines) || !lines.length || lines.length > 986 ||
        !lines.every(line => line && typeof line.partNumber === 'string' && line.partNumber.length > 0 &&
          typeof line.description === 'string' && line.description.length <= 32766 &&
          Number.isSafeInteger(line.quantity) && line.quantity > 0 && Number.isFinite(line.unitPrice) && line.unitPrice >= 0 &&
          (line.year == null || (Number.isSafeInteger(line.year) && line.year > 0)) &&
          (line.months == null || (Number.isInteger(line.months) && line.months >= 1 && line.months <= 12)) &&
          [line.discount, line.margin].every(n => n == null || (Number.isFinite(n) && n >= 0 && n <= 1)))) {
      response.status(400).send('SQO 資料有誤，每份示範報價最多可填 986 列。');
      return;
    }
    const workbookLines: QuoteLine[] = [];
    if (request.body.selections !== undefined) {
      try {
        const selections = request.body.selections;
        if (!Array.isArray(selections) || !selections.length || selections.length > lines.length) throw Error('估價資料有誤。');
        let offset = 0;
        const index = currentIndex();
        for (const selection of selections) {
          const computed = quoteSelection(index, selection, currency);
          for (const row of computed) {
            const sent = lines[offset++];
            if (!sent || !Object.entries(row).every(([key,val]) => sent[key] === val)) throw Error('報價資料已變更，請重新估價。');
          }
          workbookLines.push(...workbookOrder(computed));
        }
        if (offset !== lines.length) throw Error('報價明細筆數已變更。');
      } catch (error) {
        response.status(409).send(error instanceof Error ? error.message : '無法核對報價。');
        return;
      }
    } else {
      workbookLines.push(...workbookOrder(lines));
    }
    try {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('示範估價');
      sheet.addRow(['示範估價單', '幣別', currency]);
      sheet.addRow(['料號', '品名', '數量', '單價', '月數', '折扣', '毛利率', '牌價小計', '折後小計']);
      for (const line of workbookLines) {
        sheet.addRow([line.partNumber, line.description, line.quantity, line.unitPrice, line.months, line.discount, line.margin, amounts(line).list, amounts(line).eu]);
      }
      sheet.getColumn(2).width = 70;
      response.attachment('demo-quote.xlsx').send(Buffer.from(await workbook.xlsx.writeBuffer()));
    } catch {
      response.status(500).send('無法產生示範報價單。');
    }
  };
}
