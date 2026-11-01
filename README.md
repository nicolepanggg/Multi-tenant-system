# sheklei
sheklei Classroom observation and scoring system

## 活動資料功能

activity 表及 API 已提供：學校須開通 tpl_activity，一般角色須獲授權才能查看本校全部活動；admin、super_admin 可新增、修改、刪除。author 由登入帳戶自動填入。Developer 可跨校唯讀查詢。活動前端畫面尚未提供，使用方式見 [學校教學](create_account.md)、[Developer 教學](developer_control.md) 及 [API 清單](api_list.md)。

## 測試

`npm test` 執行後端 API 與 SQLite 測試；`npm run test:browser` 執行 Chromium 測試；`npm run test:all` 執行全部。首次執行瀏覽器測試前需使用 `npx playwright install chromium` 安裝測試瀏覽器。測試範圍及待實作的畫面流程見 [測試文件](e2eTests/README.md)。

## 開發啟動

在專案根目錄安裝全部依賴：

```powershell
npm ci
```

依賴由 npm workspaces 統一管理，只保留根目錄的 `package-lock.json`。新增依賴請使用 `npm install <package> --workspace backend` 或 `npm install <package> --workspace frontend`。npm 會盡量共用根目錄的 `node_modules`，有版本衝突時可能保留子目錄依賴。

同時啟動 backend 和 frontend：

```powershell
npm run dev:full
```

`npm run dev` 也可啟動兩者。Frontend：http://localhost:4174；Backend：http://localhost:3000。按 Ctrl+C 停止兩者，任一程序結束時也會停止另一個。

Backend 使用 SQLite 及 `backend/.env` 的資料庫設定，可設定 `DB_TYPE=sqlite` 和 `SQLITE_PATH=./data/sheklei.sqlite`。

單獨啟動可使用 `npm run dev:backend` 或 `npm run dev:frontend`。

## 在另一部電腦使用

1. 安裝 Node.js 22.13 或以上版本（包含 npm），並取得專案程式碼。
2. 在專案根目錄執行一次 `npm ci`，即可安裝根目錄、backend 和 frontend 的全部依賴，不需要分別執行三次安裝，也不需要複製 `node_modules`。
3. 將 `backend/.env.example` 複製為 `backend/.env`，按新電腦的環境調整資料庫和 JWT secret。`.env` 不會隨 Git 複製。
4. 在專案根目錄執行 `npm run dev:full`，同時啟動前後端。

使用 MySQL 時，需另外準備 MySQL 服務及資料庫連線設定。使用 SQLite 時，設定 `DB_TYPE=sqlite`，啟動後會建立新的資料庫；舊電腦的資料不會自動同步。
