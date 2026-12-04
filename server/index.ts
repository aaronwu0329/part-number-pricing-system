import { buildPerpetualIndex } from './perpetualIndex';
import type { PriceLevel } from '../src/lib/types';
import { exportSqo } from './exportSqo';
import {interpretNeed, modelRows} from './aiNeed';
import express from 'express';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BackendStatus, CatalogSearchRequest } from '../src/api/types';
import { CatalogStore } from './catalogStore';
import { prepareCatalogSearch, searchCatalog } from './catalogSearch';
import { getNoviceAvailability, getNoviceProducts } from './noviceAvailability';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.BACKEND_PORT ?? 3012);
const host = process.env.BACKEND_HOST ?? '127.0.0.1';
const catalog = new CatalogStore();

await catalog.loadFromDisk();
prepareCatalogSearch(catalog.rows);

const app = express();

app.post('/api/catalog', express.raw({ type: () => true, limit: '100mb' }), async (request, response) => {
  try {
    if (!Buffer.isBuffer(request.body) || !request.body.length) {
      response.status(400).json({ error: 'CSV 檔案內容不可為空' });
      return;
    }
    await catalog.replaceFromUpload(
      request.body,
      decodeURIComponent(String(request.header('x-file-name') ?? 'uploaded.csv')),
      request.header('x-file-last-modified') ?? undefined
    );
    prepareCatalogSearch(catalog.rows);
    response.json({ catalog: catalog.status });
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.use(express.json({ limit: '1mb' }));


let indexedRows = catalog.rows;
let perpetualIndex = buildPerpetualIndex(indexedRows);
function currentIndex() {
  if (indexedRows !== catalog.rows) {
    indexedRows = catalog.rows;
    perpetualIndex = buildPerpetualIndex(indexedRows);
  }
  return perpetualIndex;
}
app.post('/api/export-sqo', exportSqo(currentIndex));
app.get('/api/perpetual/:part', (req, res) => {
  const level = String(req.query.level ?? 'srp_ref');
  if (!/^(srp_ref|svp_(bl|[d-j]|ed|gv))$/.test(level)) { res.sendStatus(400); return; }
  const index = currentIndex();
  const family = index.lookup(req.params.part, level as PriceLevel);
  if (req.query.includeItem === '1') {
    const item = index.item(req.params.part, level as PriceLevel);
    if (!item) { res.sendStatus(404); return; }
    res.json({ item, family });
    return;
  }
  res.json(family);
});

app.get('/api/status', async (_request, response) => {
  const status: BackendStatus = {
    backend: 'ready',
    catalog: catalog.status
  };
  response.json(status);
});

app.post('/api/admin/reload-catalog', async (request, response) => {
  const remoteAddress = request.socket.remoteAddress ?? '';
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress)) {
    response.status(403).json({ error: '僅允許本機排程重新載入目錄' });
    return;
  }
  try {
    await catalog.loadFromDisk();
    prepareCatalogSearch(catalog.rows);
    response.json({ catalog: catalog.status });
  } catch (error) {
    response.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

app.post('/api/novice-ai', async (req,res) => {
  try {res.json(await interpretNeed(catalog.rows,req.body));}
  catch(error){res.status(400).json({error:error instanceof Error ? error.message : 'AI unavailable'});}
});
app.post('/api/novice-ai/search', (req,res) => {
  const term=req.body?.model;
  if(typeof term!=='string'||term.length>150){res.sendStatus(400);return;}
  res.json(searchCatalog(modelRows(catalog.rows,term),req.body));
});

app.post('/api/catalog-search', (request, response) => {
  try {
    response.json(searchCatalog(catalog.rows, request.body as CatalogSearchRequest));
  } catch (error) {
    response.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

const distPath = join(projectRoot, 'dist');
app.post('/api/novice-options', (request, response) => {
  try {
    const result=getNoviceAvailability(catalog.rows, request.body ?? {});
    const scope=request.body?.aiScope;
    if(scope && typeof scope.model==='string' && scope.model.length<=150){
      const rows=modelRows(catalog.rows,scope.model);
      const query=request.body.product;
      const filters=scope.filters??{};
      result.total=searchCatalog(rows,{query,filters}).matchedUniqueParts;
      const mapping={deployment:'deploymentModel',purchase:'purchaseCategory',platform:'environment',edition:'productEdition'} as const;
      const labels:Record<string,string>={'地端':'地端／自行管理','SaaS':'雲端／SaaS','訂閱':'授權訂閱','續約':'續約／維護續約','升級':'升級／轉換既有授權','OpenShift':'容器／OpenShift','Windows':'Windows／x86','Linux on IBM Z':'IBM Z／LinuxONE／大型主機','x86':'Distributed／一般伺服器'};
      for(const [field,facet] of Object.entries(mapping) as [keyof typeof mapping,string][]){
        for(const value of Object.keys(result.counts[field])){
          result.counts[field][value]=searchCatalog(rows,{query,filters:{...filters,[facet]:labels[value]??value}}).matchedUniqueParts;
        }
      }
    }
    response.json(result);
  } catch (error) {
    response.status(400).json({ error: error instanceof Error ? error.message : String(error) });
  }
});
app.get('/api/novice-products', (_request, response) => response.json(getNoviceProducts(catalog.rows)));

if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((request, response, next) => {
    if (request.method !== 'GET' || request.path.startsWith('/api/')) {
      next();
      return;
    }
    response.sendFile(join(distPath, 'index.html'));
  });
}

app.listen(port, host, () => {
  console.log(`Backend listening on http://${host}:${port}`);
  console.log(`Catalog loaded: ${catalog.status.rowCount.toLocaleString()} rows`);
});
