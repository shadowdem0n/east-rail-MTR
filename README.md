# 东铁线空车助手

手機優先的東鐵綫上水→金鐘列車預報。由香港港鐵 Next Train API 提供實時時間，始發站是估計，不是官方核實。這不是客量或空位預報。

## 運行
- Node.js 22+。`npm test`、`npm run build`、`npm run dev`。不需要安裝套件。
- 路徑：`/` PWA、`/api/trains` JSON、`/api/health` 健康狀態。預報不可離線；離線僅提供介面。
- Sites 自行發佈前須先由 Sites 建立專案，依 .openai/hosting.example.json 加入你自己的 project_id 後存為 .openai/hosting.json。Sites 發佈內容為 `dist/server/index.js` 和 `dist/drizzle` 中的 D1 migration。開頁時約每 15 秒輪詢；服務端向三站拉取、用時間桶合併並保存至 D1，分析最近 15 分鐘。手機不存放歷史。沒有 Scheduler 的部署在無人訪問時不取樣。
- 可選獨立 Cloudflare Workers + D1：先在自己的 Cloudflare 帳戶建立 D1，複製 `wrangler.example.toml` 為 `wrangler.toml` 並填自己的 database_id。運行 `npm run build`、`npx wrangler d1 migrations apply DB --remote`、`npx wrangler deploy`。範例每分鐘喚醒一次，在一分鐘內收集最多四個快照；請按帳戶配額和資料提供方條款調整。這條路線與 Sites 託管相互獨立。不要把憑證或資料庫密鑰寫入倉庫。

## 取樣與判斷
[港鐵數據字典](https://opendata.mtr.com.hk/doc/Next_Train_DataDictionary_v1.7.pdf#page=9) 定義 A=到站、D=開出；實測 JSON 用 `timeType`，亦支援文件的 `timetype`。source 是佔位欄位，seq 會隨每次預報重排，不是列車 ID。API 只提供最多四個預報，`time` 實測跟隨整分鐘偏移、秒數跟資料更新走。標為 D 不等於已發車或官方確認該站為始發站。

- 按香港時區規範化 SHS、LOW、LMC 的南行預報，在歷史中連結相鄰快照（終點、月台、路線、時間），保留有反覆證據的羅湖、落馬洲列車軌跡。
- 以寬鬆的工程初值羅湖 2–6 分鐘、落馬洲 4–10 分鐘配對，中心 4 / 7 分鐘；遇到足夠且孤立的回放配對，可用其中位數修正中心。這些配對只是弱標籤，不是準確率測試。
- 同列車可能配到多班，兩條支線時間相近，資料中斷、延誤、過時或候選太接近時，顯示未知。綠色需要上水 D 在多個更新中一致、上下游時間窗完整且未見可行的支線候選；仍只能標「疑似」。上水始發若在 feed 中標 A 或缺少足夠證據，可能不被識別。
- `node scripts/watch.mjs 64 /tmp/mtr-samples.jsonl` 取樣，`node scripts/replay.mjs /tmp/mtr-samples.jsonl` 統計欄位和覆蓋率。不同時間點的預報可重複同一班，不能當獨立樣本。
- 要估算真實準確率：用有時間戳的上水站獨立紀錄（如始發廣播、同一列車的車隊編號／營運記錄）逐班對照。將工作日早高峰、晚間、非高峰分段。按獨立班次報告三懷疑來源的精確率、覆蓋率及未知比率；可用港鐵公佈的首車作代理核對，不算獨立全樣本真值。

實時資料：[DATA.GOV.HK](https://data.gov.hk/tc-data/dataset/mtr-data2-nexttrain-data)。非港鐵官方應用。
