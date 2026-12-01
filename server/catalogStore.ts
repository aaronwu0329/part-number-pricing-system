import { basename } from 'node:path';
import type { CsvStatus, InstanaPriceRow } from '../src/lib/types';
import { parseCsv } from '../src/lib/csv';
import { demoRows } from './demoCatalog';
const countInstanaRows = (rows: InstanaPriceRow[]) => rows.filter(row => /instana/i.test(row.product_name)).length;
export class CatalogStore {
  rows: InstanaPriceRow[] = [];
  partNumbers = new Set<string>();
  status: CsvStatus = { fileName: '尚未載入', rowCount: 0, lastModified: '-', instanaCount: 0, source: 'none' };

  async loadFromDisk() {
    this.rows = demoRows();
    this.refreshPartNumbers();
    this.status = { fileName: '示範目錄（虛構資料）', rowCount: this.rows.length, lastModified: '-', instanaCount: 0, source: 'auto' };
  }

  async replaceFromUpload(buffer: Buffer, fileName: string, lastModified?: string): Promise<void> {
    const safeName = basename(fileName || 'uploaded.csv');
    this.rows = await parseCsv(buffer.toString('utf8'), safeName);
    this.refreshPartNumbers();
    this.status = {
      fileName: safeName,
      rowCount: this.rows.length,
      lastModified: lastModified ? new Date(lastModified).toLocaleString('zh-TW') : new Date().toLocaleString('zh-TW'),
      instanaCount: countInstanaRows(this.rows),
      source: 'upload'
    };
  }

  private refreshPartNumbers(): void {
    this.partNumbers = new Set(this.rows.map((row) => row.part_number.trim().toUpperCase()).filter(Boolean));
  }
}
