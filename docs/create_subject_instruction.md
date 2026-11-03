# AI 建立 Subject／Activity 類型功能的指引

[English version](create_subject_instruction.en.md)

本文件供 AI 在本專案建立新業務功能時遵循，以現有 Activity 為參考。「Subject」是新功能的示例名稱，不代表收到本文件便要直接建立 Subject 資料表。先向使用者確認功能與 CRUD 規則，再進行實作。

本文件及相關操作教學統一放在 `docs/`。下文以反引號標示的檔案路徑均相對於專案根目錄；Markdown 連結則相對於本文件所在的 `docs/`。

## 1. 開始前先閱讀專案

閱讀適用的 `AGENTS.md`（如有），以及以下檔案，確認目前實作，避免直接複製舊範例：

- [既有新增 Template 指南](new_template_guide.md)
- [Activity 路由](../backend/routes/activity.routes.js) 與 [Activity 參與者路由](../backend/routes/activity-list.routes.js)
- [Template 授權 middleware](../backend/middlewares/template-access.js)
- [應用程式及路由註冊](../backend/app.js)
- [資料表定義](../backend/db/schema.js) 與 [資料庫關係圖](../backend/db/schema.mmd)
- [動態 API 目錄](../backend/routes/endpoints.routes.js) 與 [API 清單](api_list.md)
- [帳戶與 Postman 教學](create_account.md) 與 [Developer 操作教學](developer_control.md)

## 2. 必須先詢問使用者如何建立 CRUD

整理現有需求，將仍未確定的事項集中詢問；已明確回答的項目不用重問。未確認的業務規則不可自行當成使用者決定。

可使用以下問題清單：

1. 新功能的中英文名稱、用途、資料表名稱、API 路徑，以及 Template 代碼是甚麼？使用既有 Template，還是新增例如 `tpl_subject`？
2. Create：誰可以新增？需要哪些欄位？哪些必填？預設值、長度、格式及重複判斷規則是甚麼？是否需要批次匯入或檔案上傳？
3. Read：誰可以查看？可查看本校全部、自己建立或指定對象的資料？需要哪些搜尋、篩選、排序及分頁？
4. Update：誰可以修改？哪些欄位可以修改？哪些狀態下禁止修改？PATCH 的 JSON 欄位是完整替換還是合併？
5. Delete：誰可以刪除？使用永久刪除還是軟刪除？有子資料時禁止刪除、保留還是級聯刪除？
6. Schema：有哪些主表、明細表、關聯表？每個欄位的型別、外鍵、唯一限制及索引應如何設計？是否需要業務代碼？
7. 是否需要審批、發佈、評分等流程？各狀態及允許的操作是甚麼？不要因 Activity 有流程而自動加入。
8. 是否需要 Developer 跨校唯讀 API？如需要寫入，必須另外確認代操作身份與作者欄位設計。

提問時可列出 Activity 的現行規則作為建議：一般角色取得 Template 使用權後可讀取本校 Activity，新增、修改及刪除限本校管理員；仍應讓使用者確認新功能是否採用同一規則。

開始實作前，整理一份具體設計：資料表欄位表、關聯、CRUD 權限矩陣、API method／path／body／response，以及刪除和狀態規則。必要問題未回答時，可繼續閱讀及準備設計，但不要實作依賴答案的業務行為。

## 3. 設計 backend/db/schema.js

本次新功能建立的**每一張資料表**，包含主表、明細表及關聯表，必須包含以下四欄；不可因為是關聯表而省略：

| 欄位 | 建議定義 | 規則 |
| --- | --- | --- |
| `school_code` | `TEXT NOT NULL` | 由已驗證登入身份取得，用於學校隔離 |
| `author` | `TEXT NOT NULL` | 原始建立者，由後端填入，修改時保留 |
| `create_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | 建立時間，修改時保留 |
| `update_at` | `TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP` | 每次成功修改時由後端更新 |

欄位名稱必須使用 `create_at`、`update_at`，不要自行改成 `created_at`、`updated_at`。API 可沿用現有的 `createdAt`、`updatedAt` 命名。

這項要求適用於本次新功能的新表，不表示要順便改動所有既有系統表。既有指南對關聯表的豁免不適用於本文件要求的新表。

以下僅為設計範例，必須按已確認的需求調整業務欄位：

```sql
CREATE TABLE IF NOT EXISTS subject (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  school_code TEXT NOT NULL REFERENCES schools(school_code),
  user_code TEXT NOT NULL,
  author TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  title TEXT NOT NULL,
  create_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  update_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (school_code, user_code) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, author) REFERENCES users(school_code, user_code),
  FOREIGN KEY (school_code, updated_by) REFERENCES users(school_code, user_code)
);
```

- 沿用既有指南的 `user_code`、`updated_by` 規則，明確記錄資料所屬用戶、原始作者及最後修改者的語意。
- 所有身份及時間欄位由後端／資料庫決定；不可讓 Body 偽造學校、作者或建立時間。
- 帳戶及業務代碼通常只在校內唯一；唯一限制與外鍵必須包含 `school_code`。關聯子資料時亦須驗證同校，不可只依 ID 關聯。
- 在 `sqliteTables` 加入表，在 `sqliteIndexes` 加入符合查詢的索引。多表寫入使用既有 `db.transaction`。
- `CREATE TABLE IF NOT EXISTS` 不會更新舊表；如需升級既有資料，沿用專案的升級方式，保留資料並確保重複啟動安全。不可刪除資料庫以完成升級。

## 4. 建立 Template 使用權

學校用戶必須具備 Template 使用權才可以查看功能內容。建立資料表或隱藏前端選單都不能代替後端授權。

沿用 `templates → school_templates → role_templates`：

1. 由 Developer 建立或確認 Template 目錄項目。
2. 由 Developer 為指定學校開通 Template。
3. 由本校管理員授權給一般角色。
4. `admin`、`super_admin` 沿用既有規則，自動取得本校已開通的 Template 使用權，仍須通過學校開通檢查。

以已登入且有權限的身份，依序使用以下既有 API；代碼請換成實際值：

```http
POST /api/developer/import/templates
Content-Type: application/json

{"templateCode":"tpl_subject","templateName":"科目"}
```

```http
PUT /api/developer/schools/<schoolCode>/templates/tpl_subject
PUT /api/roles/by-code/<roleCode>/templates/tpl_subject
```

後兩個請求不需 Body，分別使用 Developer 和本校管理員身份。不可自行向全部學校開通新功能。撤銷使用權後應立即停止存取，保留業務資料。

## 5. 在 backend/routes 建立並註冊新路由

例如建立 `backend/routes/subject.routes.js`。以下為骨架，handler 仍須完整實作；寫入限定管理員僅是待使用者確認的示例：

```js
import { requireTemplateAccess } from '../middlewares/template-access.js'

export const registerSubjectRoutes = (app, { db, auth }) => {
  const access = requireTemplateAccess(db, 'tpl_subject')

  app.get('/api/subjects', auth.requireAuth, access, listSubjects)
  app.get('/api/subjects/:id', auth.requireAuth, access, getSubject)
  app.post('/api/import/subjects', auth.requireAuth, auth.requireAdmin, access, createSubject)
  app.patch('/api/subjects/:id', auth.requireAuth, auth.requireAdmin, access, updateSubject)
  app.delete('/api/subjects/:id', auth.requireAuth, auth.requireAdmin, access, deleteSubject)
}
```

- 在 `backend/app.js` import 並呼叫新路由的註冊函式，沿用現有 context。
- 每個學校內容端點，包括清單、詳情、搜尋及匯出，都要驗證登入、固定 Template 使用權及已確認的操作／資料範圍權限。
- Template 代碼由後端固定，不接受前端指定代碼來繞過檢查。
- 每個學校用戶的 SELECT、UPDATE、DELETE 均加入 `school_code = ?`；INSERT 的學校來自 `request.user.schoolCode`。使用參數化 SQL 及更新欄位白名單。
- 更新時保留 `author`、`create_at`，並設定 `updated_by` 及 `update_at = CURRENT_TIMESTAMP`。
- POST 沿用 `/api/import/` 前綴。單筆、批次及檔案支援必須明確實作，不能只憑路徑名稱宣稱支援匯入檔案。
- 只有需求包含 Developer 查詢時才加入相關 API，使用 `auth.requireDeveloper`；沿用現有跨校唯讀規則，並在通用 `registerDeveloperRoutes` 之前註冊。
- 未登入回傳 401、沒有權限回傳 403、輸入無效回傳 400、同校查無資料或跨校 ID 回傳 404、重複或業務衝突回傳 409；成功狀態及回應格式沿用專案慣例。

## 6. 實作完成後必須同步文件

功能完成的條件包含下列更新，不可只交付程式碼：

1. **更新 `backend/db/schema.mmd`**：同步所有新表、欄位、型別、主鍵、外鍵、唯一限制及表之間關係，包含每張新表的四個必要欄位。沿用檔案目前的 Mermaid 格式。
2. **更新 `docs/api_list.md`**：列出實際 method、完整路徑、登入與 Template 要求、CRUD 權限、Body、query、回應範例、錯誤碼及學校隔離規則。
3. **更新 `backend/routes/endpoints.routes.js`**：把新端點加入現有 API 目錄，正確設定身份與範圍，確保 `/api/endpoints` 與實際路由一致。
4. **新增相關操作教學 Markdown**：例如 `docs/create_subject.md`，包含功能用途、登入步驟、Template 建立／學校開通／角色授權、Postman CRUD 操作、完整 JSON 範例、成功與失敗結果及常見問題。使用測試資料及密碼佔位符，並連結 `docs/api_list.md` 與相關指南。同在 `docs/` 的文件連結使用 `api_list.md` 等檔名；連至後端程式時使用 `../backend/` 前綴。
5. 如有匯入、審批或其他獨立流程，補充相應教學；需要前端操作時，記錄實際入口及操作步驟。

教學必須描述已完成的真實功能，不可把尚未實作的範例寫成可用 API。

## 7. 驗證與交付清單

- [ ] 已向使用者確認 CRUD、欄位設計、資料範圍及刪除規則。
- [ ] 已建立並註冊新路由，所有 handler 均已實作。
- [ ] 每張新表均有 `school_code`、`author`、`create_at`、`update_at`。
- [ ] 已驗證有效 Template 可存取、無角色授權不可存取、學校未開通不可存取及撤銷後不可存取。
- [ ] 已驗證未登入、越權操作、跨校 ID、關聯資料跨校及偽造身份欄位均不會洩漏或修改資料。
- [ ] 已驗證 CRUD 正常流程、必要欄位、重複資料、時間更新及刪除限制；多表失敗時交易完整回滾。
- [ ] 如有資料庫升級，已驗證舊資料保留及重複初始化。
- [ ] 已完成 `backend/db/schema.mmd`、`docs/api_list.md`、API 目錄及 `docs/` 內的新操作教學，並確認相對連結指向實際檔案。
- [ ] 已依改動範圍執行適當後端測試，記錄測試結果；未能執行時說明原因。

交付時列出變更檔案、實際 API、需要執行的初始化／授權步驟、教學文件位置及驗證結果。尚有必要項目未完成時，不可宣稱功能已完成。
