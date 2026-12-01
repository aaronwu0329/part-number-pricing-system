import Papa from 'papaparse';
import type { InstanaPriceRow } from './types';

export function parseCsv(text: string, sourceFile?: string): Promise<InstanaPriceRow[]> {
  return new Promise((resolve, reject) => {
    Papa.parse<InstanaPriceRow>(text, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (header) => header.trim(),
      complete: (result) => {
        if (result.errors.length) {
          reject(new Error(result.errors.map((error) => error.message).join('; ')));
          return;
        }
        resolve(result.data.map((row) => ({ ...row, __source_file: sourceFile })));
      },
      error: (error: Error) => reject(error)
    });
  });
}

export async function parseCsvFile(file: File): Promise<InstanaPriceRow[]> {
  const text = await file.text();
  return parseCsv(text, file.name);
}

export async function loadAutoCsv(): Promise<{ rows: InstanaPriceRow[]; manifest: any } | null> {
  const manifestResponse = await fetch('/data/csv-manifest.json', { cache: 'no-store' });
  if (!manifestResponse.ok) return null;
  const manifest = await manifestResponse.json();
  const csvFiles = Array.isArray(manifest.files)
    ? manifest.files.filter((file: any) => String(file.fileName ?? '').toLowerCase().endsWith('.csv'))
    : manifest.found
      ? [manifest]
      : [];
  if (!csvFiles.length) return { rows: [], manifest };

  const loaded = await Promise.all(
    csvFiles.map(async (file: any) => {
      const csvResponse = await fetch(file.copiedTo, { cache: 'no-store' });
      if (!csvResponse.ok) return [];
      const text = await csvResponse.text();
      return parseCsv(text, file.fileName);
    })
  );
  return { rows: loaded.flat(), manifest };
}
