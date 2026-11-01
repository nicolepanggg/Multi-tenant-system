# AI 新增 Template 與業務資料表實作指南

[English version](new_template_guide.en.md)

本文件供 AI 或開發者在本專案新增 Template 功能時使用。以目前的 tpl_activity、activity 資料表及 activity.routes.js 為參考；開始修改前先閱讀實際程式，確保指南與目前實作一致。

## 1. 目標與適用範圍

新增一個 Template 功能應包含：Template 目錄項目、獨立業務資料表、受授權保護的 API、API 目錄、文件及測試。

本指南要求每張新建的 Template 業務資料表都包含 school_code、user_code、author、updated_by、create_at、update_at，另加 id 及業務欄位。不要因 user_code 與 author 初始值相同而自行刪除任一欄位。此要求不代表需要重建現有系統表或替 school_templates、role_templates 等關聯表加入這些欄位。

Template 是功能及授權識別碼，不是可由前端動態指定的資料表名稱。每個新功能由後端固定對應其 Template 與業務表，例如：

```text
tpl_report
    ↓ requireTemplateAccess(db, 'tpl_report')
/api/reports
    ↓ school_code 篩選與參數化 SQL
report 資料表
```

## 2. 實作前確認

先確認功能代碼（例如 tpl_report）、Template 名稱、業務表名稱（例如 report）、API 複數路徑（例如 reports）、業務欄位及查看／寫入權限。沒有另行指定時，沿用 activity 的規則：

- 一般用戶須獲角色授權，才能查看本校全部資料，不限自己建立的資料。
- admin、super_admin 自動取得本校已開通的 Template 使用權。
- 新增、修改及刪除限本校 admin、super_admin，且本校必須已開通 Template。
- 啟用中的 Developer 可跨校唯讀查詢，不受個別學校 Template 開通或學校停用限制。
- 不提供 Developer 寫入操作，除非使用者另行要求。

## 3. 必備欄位及語意

| 資料庫欄位 | API 欄位 | 來源與規則 |
| --- | --- | --- |
| id | id | INTEGER 主鍵，自動產生 |
| school_code | schoolCode | 登入身份的 request.user.schoolCode；建立後不可由一般 PATCH 改變 |
| user_code | userCode | 資料的原始建立用戶；目前新增時等於登入帳戶，更新時保留 |
| author | author | 原始作者；新增時使用 request.user.userCode，更新時保留 |
| updated_by | updatedBy | 最後修改者；新增及每次成功修改時使用 request.user.userCode |
| create_at | createdAt | 資料庫建立時間，新增後保留 |
| update_at | updatedAt | 新增時預設目前時間；每次成功修改時由 SQL 更新 |

user_code 與 author 在目前規則下會相同，但兩欄均須保留。未來如需讓 user_code 表示「資料所屬用戶」，應另行定義可指派範圍及同校驗證，不可默默改變其語意。

上述身份與時間欄位全部由後端或資料庫決定，不可信任 Body 提交的 schoolCode、school_code、userCode、user_code、author、updatedBy、updated_by 或時間值。PATCH 使用明確的可修改業務欄位白名單。

## 4. 資料表範例

在 backend/db/schema.js 的 sqliteTables 加入資料表，並在 sqliteIndexes 加入索引。以下 report 僅為範例，請換成新功能的固定名稱及欄位：

```sql
CREATE TABLE IF NOT EXISTS report (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_code TEXT NOT NULL REFERENCES schools(school_code),
  user_code TEXT NOT NULL,
  author TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '{}',
  create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_code, user_code) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, author) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, updated_by) REFERENCES users(school_code, user_code)
);

CREATE INDEX IF NOT EXISTS idx_report_school_id ON report(school_code, id);
```

帳戶代碼只在校內唯一，因此三個帳戶外鍵都要包含 school_code。不要只以 user_code 關聯帳戶。預設不級聯刪除作者的業務紀錄；帳戶停用不應導致歷史資料消失。

可篩選、排序、統計的重要業務內容應使用獨立欄位；details 只存補充的 JSON 物件。後端驗證、JSON.stringify 後寫入，讀取時 JSON.parse 回傳。更新 details 預設完整替換，文件要清楚說明，不可讓使用者誤以為會自動合併。

CREATE TABLE IF NOT EXISTS 只建立新表，不會升級已有同名表。若實際資料庫已有舊表，先檢查結構並提出保留資料的升級方式；不要刪除資料庫或假設重啟即可修改欄位。

## 5. Template 目錄及學校、角色授權

新建業務表不代表自動向所有學校開通功能。使用既有 Developer API 建立 Template，須先登入 Developer：

```http
POST /api/developer/import/templates
```

```json
{
  "templateCode": "tpl_report",
  "templateName": "報告"
}
```

再向指定學校開通，不需 Body：

```http
PUT /api/developer/schools/octopus-school/templates/tpl_report
```

最後以同校管理員登入，分配給一般角色，不需 Body：

```http
PUT /api/roles/by-code/teacher/templates/tpl_report
```

資料庫授權關係為 templates → school_templates → role_templates，複合外鍵保證角色及學校開通權同校。一般業務表不需要儲存固定的 template_code，也不要連到 school_templates 作級聯刪除：撤銷 Template 權限應停止存取，保留業務紀錄。

不要使用前端傳入的 templateCode 決定是否略過權限，亦不要依 templateCode 拼接任意 SQL 資料表名稱。

## 6. 新增路由及共用權限檢查

建立 backend/routes/report.routes.js，沿用 activity.routes.js 的註冊方式及共用 middleware：

```js
import { requireTemplateAccess } from '../middlewares/template-access.js'

export const registerReportRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_report')

  app.get('/api/reports', auth.requireAuth, access, listReports)
  app.get('/api/reports/:id', auth.requireAuth, access, getReport)
  app.post('/api/import/reports', auth.requireAuth, auth.requireAdmin, access, createReport)
  app.patch('/api/reports/:id', auth.requireAuth, auth.requireAdmin, access, updateReport)
  app.delete('/api/reports/:id', auth.requireAuth, auth.requireAdmin, access, deleteReport)

  app.get('/api/developer/reports', auth.requireAuth, auth.requireDeveloper, listAllReports)
  app.get('/api/developer/reports/:id', auth.requireAuth, auth.requireDeveloper, getAnyReport)
}
```

上段為路由骨架，listReports 等 handler 需要實作，不能直接當成完整可執行模組。請在 app.js import 並註冊；有 /api/developer 路徑時，須在既有 registerDeveloperRoutes 之前註冊，避免被其通用學校路由解讀。

業務資料 POST 必須沿用 /api/import/ 前綴。新功能若只支援單筆新增，明確拒絕陣列，勿把它描述成批次匯入；如需批次，另行實作及驗證逐筆交易與報告。

批次實例可參考 `backend/routes/import.routes.js` 的 `/api/import/users` 及 `backend/utils/user-import.js` 的檔案解析。此 API 接受 JSON 陣列或 multipart `file` 上傳 `.xlsx`／JSON 陣列 `.json`，每批 1–200 筆、檔案上限 2 MiB。每筆使用獨立交易；批次 HTTP 200 回應包含新增／更新／失敗統計及失敗列報告，Excel 使用實際工作表行號。擴充 API 時應保留既有單一物件回應。檔案支援目前限用戶匯入，不可假設其他匯入 API 亦接受 Excel；須記錄及測試檔案類型、欄位、限制、重複資料、學校隔離與權限。操作見 [API 清單](../api_list.md) 及 [Postman 教學](../create_account.md)。

## 7. SQL 學校隔離及作者填入

每個學校用戶的 SELECT、UPDATE、DELETE 都必須以已驗證的 schoolCode 限定範圍，即使已先通過 Template middleware：

```sql
SELECT * FROM report WHERE id = ? AND school_code = ?;

UPDATE report
SET title = ?, updated_by = ?, update_at = CURRENT_TIMESTAMP
WHERE id = ? AND school_code = ?;

DELETE FROM report WHERE id = ? AND school_code = ?;
```

```js
const schoolCode = request.user.schoolCode
const userCode = request.user.userCode
// INSERT 使用 schoolCode，以及 userCode 填入 user_code、author、updated_by。
// UPDATE 只用 userCode 更新 updated_by，保留 user_code、author、create_at。
```

同校找不到指定 ID 或該 ID 屬於其他學校，一律回傳 404。不要先不帶學校條件查出其他學校紀錄，再將其內容或學校名稱回傳。

Developer 查詢可不帶學校條件，但必須先驗證啟用中的 Developer；列表支援 schoolCode 篩選。Developer 寫入不可直接沿用學校 INSERT：Developer 不屬於 users 表，作者外鍵及代操作規則需要另行設計。

## 8. 驗證及回應慣例

- 未登入或登入失效回傳 401；沒有 Template 使用權或不是寫入管理員回傳 403。
- ID、字串、JSON 等輸入無效回傳 400；資料不在可操作範圍回傳 404。
- 單筆新增回傳 201；查詢、更新、刪除成功回傳 200。
- 列表提供 limit（預設 50，上限 200）、offset（預設 0）及固定排序，回傳 data、total、limit、offset。
- PATCH 未提交的業務欄位保留；完全沒有有效更新欄位回傳 400。
- 欄位長度、details 型別及業務規則在寫入前驗證。不要回傳密碼雜湊、SQL 或其他學校資料。
- 使用現有 db.transaction 保證多步寫入的完整性，不自行拼接 BEGIN／COMMIT 或繞過 SQLite 操作佇列。

## 9. API 目錄與文件

更新 backend/routes/endpoints.routes.js，加入學校查詢／管理路徑及 Developer 查詢路徑。不要將新路徑列在目錄，卻未在 app.js 註冊。Developer 指定學校的共用路由不會自動包含新功能，除非實際新增對應註冊。

至少同步更新：

| 文件 | 更新內容 |
| --- | --- |
| api_list.md | 所有新 API、權限、Body、分頁及狀態 |
| create_account.md | 學校新增、查詢、修改、刪除與授權測試流程 |
| developer_control.md | Template 建立／開通及跨校查詢範例 |
| backend/db/schema.mmd | 新表、基本欄位、同校複合外鍵及備註 |
| backend/README.md | 功能與啟動建表說明 |
| README.md | 功能入口及教學連結 |
| e2eTests/README.md | 測試涵蓋範圍 |

若新增前端，再更新 frontend/README.md 及相關操作說明；沒有前端時清楚註明目前只有 API。docs/classDiagram.md、docs/boss.md 如仍為歷史設計，保留其定位並指向目前 schema.mmd，不要冒稱其全部內容已與資料庫一致。

## 10. 必要測試

在 e2eTests/backend 新增功能測試，使用獨立資料庫及既有 fixture：

1. 未登入存取被拒絕，無角色授權或學校未開通回傳 403。
2. 已獲授權的一般角色可讀本校全部資料，但不能新增、修改或刪除。
3. admin、super_admin 仍須本校已開通，才可執行 CRUD。
4. 使用同一份既有登入 Token，撤銷角色或學校授權後立即失去存取權。
5. 重開學校授權後資料仍在；一般角色舊手動授權不會自動恢復。
6. 偽造 schoolCode、userCode、author、updatedBy 不會改變系統填入值。
7. 第二位同校管理員修改資料時，author／user_code 不變，updated_by 正確改變。
8. 其他學校即使使用相同 userCode、roleCode，仍不能透過 ID 查看、修改或刪除資料。
9. Developer 可跨校及篩選學校讀取，停用 Developer 後立即失去存取權。
10. 分頁、無效 ID、缺少必填欄位、details 格式、部分更新及刪除後 404 均符合文件。
11. PRAGMA foreign_key_check 無錯誤；API 目錄包含實際提供的新路徑，身份過濾不洩漏管理 API。

在專案根目錄執行 npm test；若環境不允許測試 runner 啟動子程序，可逐檔執行 `node --test --experimental-test-isolation=none <test-file>`。只在實際新增／修改前端時加跑對應前端檢查。

## 11. 可直接交給 AI 的任務範本

```text
請依 docs/new_template_guide.md，參考 activity 的實作新增功能。

Template 代碼：tpl_report
Template 名稱：報告
業務資料表：report
學校 API 路徑：/api/reports
新增 API 路徑：/api/import/reports
Developer 查詢：/api/developer/reports
業務欄位：title、description、details（依實際需要補充）

每張新業務表必須保留 id、school_code、user_code、author、updated_by、
create_at、update_at，身份欄位由後端填入，複合外鍵確保同校帳戶。
一般獲授權角色可讀本校全部資料；寫入限學校管理員。
Developer 跨校唯讀。使用共用 Template 權限 middleware。
不要自動向全部學校開通，不要因撤銷授權刪除業務資料。
請完成路由註冊、API 目錄、schema.mmd、文件、測試，並回報驗證結果。
```
