# IBM 料號查詢與估價系統 · 公開示範版

輸入料號或用中文描述需求，系統會找出候選產品，自動帶入能辨識的條件。確認授權數量和購買月數後，就能估價並下載 Excel。本版內建五筆虛構的料號與示範單價，適合在本機試操作。正式價目、歷史訂單、客戶報價與 SQO 範本均未收錄。

## 在自己的電腦執行

使用 Node.js 24 和 npm。在專案目錄執行以下指令，再開啟 http://127.0.0.1:5184 。

```sh
npm ci
npm run build
npm start
```

開發時可改用 `npm run dev`，網頁在 5184，後端在 3012。基本查詢與估價直接使用內建資料。選用白話文的 AI 解析時，程式會連到本機 Ollama 的 qwen3:8b 模型。

## 試一次查詢

1. 在「直接查料號」輸入 `DEMO001`，或輸入 `Demo Queue` 看整個產品家族。左側選單會帶入能確認的資料。選了家族，型號清單便只顯示相符項目；缺少版本資料時，版本欄會變灰。
2. 點選 Demo Queue 的首購料號，價格層級用「SRP 參考價」。選首次買斷，數量填 2，購買月數填 24。示範單價是首購 100、續約 20，兩位使用者的兩年牌價合計為 240 美元。
3. 按估算後會下載這次選擇的示範 Excel。折扣及毛利率預設留空。這份試算表由程式產生，版面僅供展示，不適用正式 SQO 匯入。

| 示範料號 | 用途 |
|---|---|
| DEMO001 | Demo Queue 首次購買永久授權 |
| DEMO002 | 正常續約，或首購後接續維護 |
| DEMO003 | 中斷後恢復維護 |
| DEMO004 | 勾選加購進階支援才加入報價 |
| DEMO005 | Demo Cloud 按月訂閱 |

「白話文找料號」可輸入需求，再核對產品、部署方式、購買方式、版本與環境。購買方式有訂閱、買斷、續約和升級。若目前條件查不到料號，對應選項會變灰。直接搜尋的選單則依載入的目錄產生，因此示範版只會列出這五筆資料支援的組合。

## 架構與主要檔案

```mermaid
flowchart LR
  A[輸入文字或料號] --> B[React 搜尋畫面]
  B --> C[Express 查詢 API]
  D[五筆虛構目錄] --> C
  C --> E[相符料號與可選條件]
  E --> F[確認數量、月數與購買情境]
  F --> G[後端核對估價]
  G --> H[下載示範 Excel]
```

| 檔案 | 功用 |
|---|---|
| `src/CatalogExplorer.tsx`、`src/NoviceFinder.tsx` | 直接搜尋、白話文入口與連動選單 |
| `server/demoCatalog.ts`、`server/catalogStore.ts` | 建立示範資料並載入記憶體 |
| `server/catalogSearch.ts`、`server/noviceAvailability.ts` | 查料號、整理篩選條件、判斷哪些選項可用 |
| `server/perpetualIndex.ts` | 依產品、授權單位與描述關聯首購、續約、恢復及支援 |
| `src/CatalogPricingDialog.tsx`、`src/lib/catalogPricing.ts`、`src/lib/sqoPricing.ts` | 接收估價條件，計算級距及各期間的費用 |
| `server/exportSqo.ts`、`src/lib/sqoWorkbook.ts` | 核對報價明細、即時建立並下載一般 Excel |
| `server/index.ts`、`vite.config.ts` | 啟動後端及設定開發伺服器 |
