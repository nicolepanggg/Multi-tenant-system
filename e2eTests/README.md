# 測試範圍及執行方式

所有指令在專案根目錄執行：

```powershell
npm ci
npx playwright install chromium
npm test              # API 與 SQLite 測試
npm run test:browser  # Chromium 瀏覽器測試
npm run test:all      # 兩類一起執行
```

## 已實作的測試

`backend/activity.test.js` 覆蓋活動 CRUD、tpl_activity 開通及角色授權、管理員自動權限、一般角色禁止寫入、author 防冒填、分頁驗證、跨校 ID 隔離、撤銷後資料保留及 Developer 跨校唯讀與停用檢查。活動目前只有後端／Postman 操作，未新增瀏覽器畫面測試。

| 類別 | 驗證內容 | 檔案 |
| --- | --- | --- |
| 登入／登出 | 正確及錯誤密碼、不存在的學校及帳戶、停用帳戶及學校、必填欄位 | `backend/coverage.test.js`、`backend/schools.test.js` |
| Cookie | HttpOnly、SameSite、12 小時期限、JWT 過期及竄改、登入狀態恢復、登出清除 Cookie | `backend/auth.test.js`、`backend/coverage.test.js`、`frontend/app.spec.js` |
| 權限 | 未登入 401、教師管理操作 403、教師可讀角色、內建管理員角色及帳戶保護 | `backend/auth.test.js`、`backend/coverage.test.js` |
| 多校隔離 | 相同帳戶及角色代碼可跨校重用、查詢範圍、跨校修改及刪除阻擋、偽造 schoolCode 無效、同校角色外鍵 | `backend/schools.test.js`、`backend/coverage.test.js` |
| 角色管理 | 新增、重複匯入更新、改名、刪除、無效輸入、找不到資料、有使用者引用時 409、author 取自登入身分 | `backend/auth.test.js`、`backend/coverage.test.js`、`backend/sqlite.test.js` |
| 帳戶管理 | 匯入新增與更新、密碼雜湊、更新後可登入、無效角色及欄位、回應不含密碼雜湊 | `backend/coverage.test.js`、`backend/sqlite.test.js` |
| 資料庫 | 重複初始化、檔案持久化、外鍵、交易回滾及並行操作隔離 | `backend/sqlite.test.js`、`backend/schools.test.js` |
| 瀏覽器 | 現有首頁載入及重新整理、JavaScript 錯誤、瀏覽器實際接收及清除 Cookie、重新整理後仍可認證、不把憑證存入 Web Storage | `frontend/app.spec.js` |

`backend/auth.test.js` 包含使用假資料庫的 API 測試；其他 API 測試使用真實 SQLite。瀏覽器測試啟動實際 React、Express 及記憶體 SQLite，透過 Vite proxy 呼叫 API，不 mock HTTP 回應。

## 尚未實作的畫面流程

前端目前只有「Hello, World!」。經確認，本次先測現有頁面，下列項目待相關畫面完成後補測，不列為已通過：

- 登入表單輸入、錯誤提示、成功後跳轉。
- 登出按鈕及登入過期時的畫面導向。
- 帳戶與角色管理表單、列表、修改、刪除確認及錯誤訊息。
- 跨校身分在畫面上的顯示與限制。

目前的瀏覽器登入測試是在頁面內使用 `fetch` 呼叫真實 API，以驗證瀏覽器 Cookie 行為，並非登入表單操作測試。帳戶更新目前使用 import upsert API，尚無獨立帳戶刪除 API，因此不虛構帳戶刪除測試。JWT 過期測試使用已過期且有效簽署的 Token，不等待 12 小時。登出測試驗證清除瀏覽器 Cookie；目前 stateless JWT 不提供已複製 Token 的即時撤銷。

## 測試環境

Template 另有 `backend/templates.test.js` 及 `backend/template-access.test.js`：驗證全系統共用定義、developer 按學校 ID 開通、管理員指派校內角色、兩層授權交集、撤銷立即生效、跨校／未開通／重複／不存在的資料，以及無效替換不改動原有權限。

- API 測試使用記憶體 SQLite；持久化測試使用臨時目錄並在結束後清理。
- 瀏覽器測試使用獨立的 frontend `4185` 和 backend `4190` 埠，不使用日常開發服務。
- 不讀寫 `backend/data/` 的真實資料。測試帳戶及密碼由 fixture 產生，只存在測試資料庫。
- Chromium 以無介面模式執行。失敗時將 trace 保存在根目錄 `test-results/`。

User batch import tests cover JSON arrays/files, Excel uploads, per-row failure reports, independent transactions, protected roles, school isolation, and invalid/oversized input. See `backend/user-import.test.js` and the usage examples in `../api_list.md`.
