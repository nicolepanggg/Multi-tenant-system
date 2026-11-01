# 建立測試帳戶及 Postman 測試流程

## 快速開始：使用 octopus-school 管理員

以下步驟使用已建立的 `administrator` 帳戶，所屬學校為 `octopus-school`。

### 啟動 backend

在專案根目錄執行：

```powershell
npm run dev:backend
```

### 在 Postman 登入

建立一個請求並設定：

- Method：**POST**
- URL：`http://localhost:3000/api/login`
- Authorization：**No Auth**
- Body：**raw → JSON**（`Content-Type: application/json`）

```json
{
  "schoolCode": "octopus-school",
  "userCode": "administrator",
  "password": "OctopusPass123!"
}
```

以上密碼僅供本機測試；若已更改密碼，請使用新密碼。按 **Send**，應收到 `200 OK` 及使用者資料。

### 確認登入 Cookie

在 Postman 的 **Cookies** 查看 `localhost`，預設應看到 `sheklei_session`（若已修改 `AUTH_COOKIE_NAME`，則使用設定的名稱）。保持 Cookie jar 啟用，不需要手動複製 Token。

### 查看使用者列表

新增請求：

```http
GET http://localhost:3000/api/users
```

Authorization 選 **No Auth**，Body 留空。Postman 會自動帶上登入 Cookie，應回傳 `octopus-school` 的使用者列表。

### 其他基本請求

| Method | URL | 用途 |
| --- | --- | --- |
| GET | `http://localhost:3000/api/health` | 檢查服務是否正常 |
| GET | `http://localhost:3000/api/auth/me` | 查看目前登入身分 |
| GET | `http://localhost:3000/api/roles` | 查看同校角色 |
| POST | `http://localhost:3000/api/logout` | 登出，Body 留空 |

全部請求統一使用 `localhost`，避免與 `127.0.0.1` 混用導致 Cookie 沒有帶上。登出後再呼叫 `/api/auth/me`，應得到 `401`。

下方提供建立帳戶及完整 route 測試流程。使用上述帳戶時，請將 Collection 的 `schoolCode` 設為 `octopus-school`，登入時使用 `administrator` 及其密碼。

## 1. 建立測試學校及管理員

在專案根目錄的終端執行：

```powershell
cd backend
node scripts/create-user.js administrator "OctopusPass123!" "administrator" super_admin octopus-school
cd ..
npm run dev:backend
```

腳本會建立 `octopus-school` 學校、基本管理員角色及 `administrator` 帳戶。若同校帳戶已存在，會更新其名稱、角色及密碼並啟用帳戶。以上密碼只用於本機測試。

腳本參數格式（在 `backend/` 執行）：

```text
node scripts/create-user.js <userCode> <password> [chiName] [role] [schoolCode]
```

`role` 支援 `admin` 或 `super_admin`，預設為 `super_admin`；`schoolCode` 預設為 `default`。腳本使用 `backend/.env` 中的 SQLite 設定，應從 `backend/` 目錄執行。

## 2. 設定 Postman

建立 Collection，加入以下 Collection Variables：

| 變數 | 值 |
| --- | --- |
| `baseUrl` | `http://localhost:3000/api` |
| `schoolCode` | `octopus-school` |
| `roleId` | 暫時留空 |

Collection 的 Authorization 選擇 **No Auth**。有 JSON 的請求，Body 選擇 **raw → JSON**，使用 `Content-Type: application/json`。

登入後 Postman 會保存 Cookie，後續請求使用 Cookie 驗證，不需要手動填 Bearer Token。不要停用 Cookie jar，所有請求統一使用 `localhost`，不要混用 `127.0.0.1`。

開始測試未登入情況前，先清除 Postman 中 `localhost` 的舊登入 Cookie，或先呼叫 logout。

## 3. 按順序測試 routes

| 順序 | Method | URL | 預期 |
| --- | --- | --- | --- |
| 1 | GET | `{{baseUrl}}/health` | 200，服務正常 |
| 2 | GET | `{{baseUrl}}/auth/me` | 未登入時 401 |
| 3 | POST | `{{baseUrl}}/login` | 200，設定 Cookie |
| 4 | GET | `{{baseUrl}}/auth/me` | 200，自己的學校及帳戶 |
| 5 | GET | `{{baseUrl}}/users` | 200，只顯示同校使用者 |
| 6 | POST | `{{baseUrl}}/import/roles` | 200，新增角色 |
| 7 | GET | `{{baseUrl}}/roles` | 200，取得角色 ID |
| 8 | PATCH | `{{baseUrl}}/update/roles` | 200，修改角色名稱 |
| 9 | POST | `{{baseUrl}}/import/users` | 200，新增教師帳戶 |
| 10 | DELETE | `{{baseUrl}}/update/roles/{{roleId}}` | 409，角色已有使用者 |
| 11 | POST | `{{baseUrl}}/logout` | 200，清除 Cookie |
| 12 | GET | `{{baseUrl}}/auth/me` | 401，確認已登出 |

GET、DELETE 及 logout 不需要 Body。

### 登入：POST `/login`

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "administrator",
  "password": "OctopusPass123!"
}
```

登入回應包含使用者資料，JWT 透過 HttpOnly Cookie 傳送，不會在 JSON 中回傳 token。預設 Cookie 與 JWT 有效期為 12 小時。

### 新增角色：POST `/import/roles`

```json
{
  "roleName": "PM Teacher"
}
```

回應的 `data.roleCode` 為 `pm_teacher`。將 `data.roleId` 填入 Collection 的 `roleId` 變數。

也可以在此請求的 post-response script 加入以下程式，自動保存 ID：

```javascript
pm.test('Role created successfully', function () {
  pm.response.to.have.status(200);
  const body = pm.response.json();
  pm.expect(body.data.roleId).to.be.a('number');
  pm.collectionVariables.set('roleId', body.data.roleId);
});
```

### 修改角色：PATCH `/update/roles`

```json
{
  "id": {{roleId}},
  "roleName": "Postman Teacher"
}
```

`roleId` 由 Postman 替換為數字，因此不要加引號。修改名稱後，角色代碼仍是 `pm_teacher`。

### 新增／更新教師：POST `/import/users`

```json
{
  "userCode": "t000001",
  "chiName": "百找余",
  "engName": "Octopus White",
  "role": "teacher",
  "password": "TeacherTest123!",
  "isActive": true
}
```

同校相同 `userCode` 會更新既有資料及密碼。管理員帳戶必須使用本機腳本建立或管理，不能透過此 API 匯入。

## 4. 失敗及權限測試

| 操作 | 預期 |
| --- | --- |
| 登入使用錯誤密碼或不存在的學校 | 401 |
| 登入缺少 `schoolCode` | 400 |
| 登出後查看 `/users` | 401 |
| 教師登入後查看 `/users` | 403 |
| 教師新增、修改或刪除角色 | 403 |
| 管理員修改／刪除內建 `admin` 角色 | 403 |
| 新增使用者時填不存在的角色 | 400 |
| 刪除不存在的角色 ID | 404 |
| 重複匯入相同使用者或角色 | 200，更新既有資料 |

測試教師權限時，先登出管理員，再登入：

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "postman-teacher",
  "password": "TeacherTest123!"
}
```

要測試成功刪除角色，先重新登入管理員，另建一個未分配給使用者的角色，例如 `PM Temporary`，再使用其 ID 呼叫 DELETE，應得到 200。不要使用已有教師帳戶引用的角色。

## 5. 跨校隔離測試

在另一個終端從專案根目錄執行：

```powershell
cd backend
node scripts/create-user.js postman-admin "PostmanTest123!" "第二校管理員" super_admin postman-school-b
```

1. 以 `schoolCode: postman-school-b` 登入，建立一個自訂角色並記下其 ID。
2. 登出，改以 `schoolCode: octopus-school` 及 `administrator` 登入。
3. 查看 `/users` 及 `/roles`，應只看到第一校資料。
4. 以第一校管理員修改或刪除第二校的角色 ID，應得到 404。

Postman 同一網域的登入 Cookie 會隨重新登入而更換，請依序切換學校。兩校均可使用相同的帳戶及角色代碼。

## 6. 本機 Token 測試 route

```http
GET {{baseUrl}}/test/generate-token/admin
```

只限 localhost 及非 production 環境。角色支援 `teacher`、`observer`、`admin`、`super_admin`；其他值回傳 400。

此 route 回傳的是 `default` 學校測試 Token，有效期 1 小時，與上述 `octopus-school` Cookie 流程分開使用。若要測試此 Token，在獨立請求設定 Authorization 為 Bearer Token，再填入回傳的 `token`，避免與既有 Cookie 混用。

## 7. 執行整組測試

把請求按上述順序儲存到 Collection，再使用 Collection Runner 執行。需要 ID 的請求，先保存或自動擷取新增角色回應中的 ID。權限及跨校測試應另外分組，明確安排登入／登出次序。

本專案亦提供自動測試，在根目錄執行：

```powershell
npm test
npm run test:browser
npm run test:all
```

詳細範圍見 [E2E 測試文件](e2eTests/README.md)。Postman 手動測試會修改目前後端連接的資料庫；自動測試則使用獨立測試資料庫。

## Template 的兩步授權

### 第一步：developer 開通學校

在 `backend/` 目錄執行，先查看學校 ID：

```powershell
node scripts/template-access.js list
```

以下 `1` 只是範例，請替換成目標學校的實際 `id`：

```powershell
node scripts/template-access.js grant 1 tpl_activity "活動紀錄"
```

這會建立或更新全系統共用的 Template 名稱，並開通該學校。若 Template 已建立，可省略名稱。開通學校不會自動授權任何角色；developer API / CLI，校內管理員沒有開通 API。

### 第二步：學校管理員分配角色

管理員在 Postman 登入後，使用 `GET {{baseUrl}}/school/templates` 查看該校已開通的 Template，再使用 `GET {{baseUrl}}/roles` 取得目標角色的 `roleId`。

```http
PUT {{baseUrl}}/roles/{{roleId}}/templates
```

```json
{
  "templateCodes": ["tpl_activity"]
}
```

此請求會完整替換該角色的 Template 清單，傳入 `[]` 可清除角色所有 Template 權限。不能指派其他學校的角色或尚未開通的 Template；失敗時原有清單保持不變。

使用者登入後，`GET {{baseUrl}}/templates` 只列出同時獲學校及角色授權的 Template。`GET {{baseUrl}}/templates/tpl_activity` 會檢查兩層授權，再回傳 Template 名稱和代碼；目前沒有 Template 內容或填寫資料 API。管理員亦須角色授權才能使用 Template，但可透過 `/school/templates` 查看開通清單。

developer 若要撤銷學校使用權，在 `backend/` 執行：

```powershell
node scripts/template-access.js revoke 1 tpl_activity
```

這會清除該校的開通紀錄及所有角色對該 Template 的授權。重新開通後，學校需重新分配角色。各校權限獨立，其他學校不受影響。

新增 `school_templates` 可在重啟時自動建立；既有的 `templates`、`role_templates` 若仍是之前的舊欄位結構，則不會自動變更。

## Developer 平台帳戶

Developer 帳戶獨立存於 `developer_accounts`，不屬於學校。學校的 `admin`、`super_admin` 仍只可管理自己學校，不能建立或取得 developer 權限。

在 `backend/` 執行以下指令，自行替換密碼。同名帳戶會更新密碼、名稱並重新啟用：

```powershell
node scripts/create-developer.js developer-account "YOUR_STRONG_PASSWORD" "Developer"
```

後端啟動會自動建立資料表，但不會預設建立 developer 帳戶。

Postman 使用 **POST** `http://localhost:3000/api/developer/login`，Body 選 raw JSON：

```json
{
  "userCode": "developer-account",
  "password": "YOUR_STRONG_PASSWORD"
}
```

登入使用 HttpOnly Cookie，會取代目前的學校登入。登出使用 `POST /api/logout`。以下路徑均以 `/api/developer` 開頭，需要 developer Cookie：

| Method | 路徑 | 用途／Body |
| --- | --- | --- |
| GET | `/schools` | 查看所有學校 |
| POST | `/import/schools` | 建立學校或更新名稱：`{"schoolCode":"school-a","schoolName":"學校甲"}` |
| PATCH | `/schools/school-a` | 啟用／停用：`{"status":1}` 或 `{"status":0}` |
| GET | `/templates` | 查看全平台 Template |
| POST | `/import/templates` | 新增／更新：`{"templateCode":"tpl_activity","templateName":"活動紀錄"}` |
| DELETE | `/templates/tpl_activity` | 刪除 Template，同步清除所有學校及角色相關授權 |
| GET | `/school-templates` | 查看所有學校 Template 授權 |
| PUT | `/schools/school-a/templates/tpl_activity` | 授權學校使用既有 Template，無需 Body |
| DELETE | `/schools/school-a/templates/tpl_activity` | 撤銷學校及該校角色的相關授權 |
| GET | `/schools/school-a/users` | 查看指定學校用戶，不包含密碼雜湊 |
| GET | `/schools/school-a/roles` | 查看指定學校角色 |
| POST | `/schools/school-a/import/users` | 使用原用戶匯入格式；developer 亦可建立／更新該校 admin、super_admin |
| POST | `/schools/school-a/import/roles` | 使用原角色匯入格式 |
| PATCH | `/schools/school-a/update/roles` | 使用原角色更新格式 |
| DELETE | `/schools/school-a/update/roles/:id` | 刪除該校未使用的自訂角色 |
| GET | `/schools/school-a/school/templates` | 查看該校已獲授權的 Template |
| PUT | `/schools/school-a/roles/:id/templates` | 設定角色授權：`{"templateCodes":["tpl_activity"]}` |

目標學校以 URL 為準，Body 的 schoolCode 不能改變操作範圍。角色 ID 必須屬於指定學校。學校用戶仍須同時通過學校及角色的 Template 授權；撤銷後重新開通不會恢復舊角色授權。

Developer 管理 API 每次都檢查帳戶是否啟用。將 `developer_accounts.is_active` 設為 `0` 可立即阻止現有 Cookie 繼續操作。此版本提供後端 API 和 Postman 流程，尚未提供 developer 專用前端畫面。

## 參考文件

- [Postman Cookie 管理](https://learning.postman.com/docs/use/send-requests/response-data/cookies/)
- [Postman Collection Runner](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs)
