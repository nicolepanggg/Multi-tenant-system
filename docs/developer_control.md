# Developer 平台帳戶

本文件集中說明平台 Developer 的操作。學校帳戶操作請參閱 [create_account.md](create_account.md)。目前提供後端 API／Postman 操作，沒有 Developer 專用前端管理畫面。

Developer 登入後，使用 `GET /api/endpoints`（不需 Body）查看完整 API 目錄，包含 method、path、description、access、scope。此清單會重新檢查 Developer 帳戶是否啟用。學校 API 亦會列出供參考；實際跨校管理請使用 `/api/developer/...` 路徑。完整說明見 [api_list.md](api_list.md)。

Developer 帳戶獨立存於 `developer_accounts`，不屬於學校。學校的 `admin`、`super_admin` 仍只可管理自己學校，不能建立或取得 developer 權限。

平台 Developer 身份的角色代碼統一為 `developer-admin`。受保護的角色代碼只有以下三個，不能透過一般角色匯入 API 建立：

```js
export const PROTECTED_ROLE_CODES = new Set(['super_admin', 'admin', 'developer-admin'])
```

下方範例的登入帳戶名稱（`userCode`）亦使用 `developer-admin`，角色代碼（`role`）固定為 `developer-admin`。帳戶名稱可自行命名，角色代碼由後端登入時設定。學校不能透過一般匯入 API 建立此角色或指派此角色給用戶；平台權限由獨立的 Developer 帳戶及後端身份驗證決定。

在 `backend/` 執行以下指令，自行替換密碼。同名帳戶會更新密碼、名稱並重新啟用：

```powershell
node scripts/create-developer.js developer-admin "YOUR_STRONG_PASSWORD" "Developer"
```

PW:OctopusPass123!


後端啟動會自動建立資料表，但不會預設建立 developer 帳戶。

回到專案根目錄啟動後端：

```powershell
cd ..
npm run dev:backend
```

建立 Postman Collection，設定變數 `baseUrl` 為 `http://localhost:3000/api`。Authorization 選 **No Auth**，有 JSON 的請求使用 **raw → JSON**。保持 Cookie jar 啟用，所有請求統一使用 `localhost`，避免與 `127.0.0.1` 混用。

Postman 使用 **POST** `{{baseUrl}}/developer/login`，Body 選 raw JSON（不需要 schoolCode）：

```json
{
  "userCode": "developer-admin",
  "password": "YOUR_STRONG_PASSWORD" // OctopusPass123!
}
```

登入使用 HttpOnly Cookie，會取代目前的學校登入。登出使用 `POST /api/logout`。以下路徑均以 `/api/developer` 開頭，需要 developer Cookie：

| Method | 路徑 | 用途／Body |
| --- | --- | --- |
| GET | `/schools` | 查看所有學校 |
| POST | `/import/schools` | 依 school_code 新增或更新；支援單一物件或最多 200 間學校的陣列，格式見下方 |
| PATCH | `/schools/school-a` | 啟用／停用：`{"status":1}` 或 `{"status":0}` |
| GET | `/templates` | 查看全平台 Template |
| POST | `/import/templates` | 新增／更新：`{"templateCode":"tpl_activity","templateName":"活動紀錄"}` |
| DELETE | `/templates/tpl_activity` | 刪除 Template，同步清除所有學校及角色相關授權 |
| GET | `/school-templates` | 查看所有學校 Template 授權，以 school_code 識別學校 |
| PUT | `/schools/school-a/templates/tpl_activity` | 授權學校使用既有 Template，無需 Body |
| DELETE | `/schools/school-a/templates/tpl_activity` | 撤銷學校及該校角色的相關授權 |
| GET | `/schools/school-a/users` | 查看指定學校用戶，不包含密碼雜湊 |
| GET | `/schools/school-a/roles` | 查看指定學校角色 |
| POST | `/schools/school-a/import/users` | 新增／更新用戶：`{"userCode":"administrator","chiName":"學校管理員","role":"admin","password":"YOUR_SCHOOL_ADMIN_PASSWORD","isActive":true}`；亦可指派 super_admin 或該校既有自訂角色 |
| POST | `/schools/school-a/import/roles` | 以 roleCode 新增／更新：`{"roleCode":"teacher","roleName":"Teacher","roleName_chi":"教師"}`；支援最多 200 筆陣列，逐筆儲存，回傳 created、updated、failed，失敗時附 report |
| PATCH | `/schools/school-a/update/roles` | 修改自訂角色名稱：`{"id":123,"roleName":"Class Teacher","roleName_chi":"班主任"}`；角色代碼不變 |
| DELETE | `/schools/school-a/update/roles/:id` | 刪除未使用的自訂角色，例如 `/schools/school-a/update/roles/123`；無需 Body，以 schoolCode 及角色數字 ID 判斷 |
| GET | `/schools/school-a/school/templates` | 查看該校已獲授權的 Template |
| PUT | `/schools/school-a/roles/:id/templates` | 設定角色授權：`{"templateCodes":["tpl_activity"]}` |
| PUT | `/schools/school-a/roles/by-code/teacher/templates/tpl_activity` | 新增單一角色授權，無需 Body，不影響其他授權 |
| DELETE | `/schools/school-a/roles/by-code/teacher/templates/tpl_activity` | 移除單一角色手動授權，無需 Body，不影響其他授權 |

目標學校以 URL 為準，Body 的 schoolCode 不能改變操作範圍。角色 ID 必須屬於指定學校。`admin` 及 `super_admin` 自動取得本校已開通的所有 Template 權限；其他角色仍須個別角色授權。撤銷後重新開通不會恢復舊的手動角色授權，但 admin 及 super_admin 的自動權限會恢復。

Developer 管理 API 每次都檢查帳戶是否啟用。將 `developer_accounts.is_active` 設為 `0` 可立即阻止現有 Cookie 繼續操作。此版本提供後端 API 和 Postman 流程，尚未提供 developer 專用前端畫面。


## 新增學校及建立管理員：完整流程

先完成上方 Developer 登入，再依序發送以下請求。

### 1. 批次新增或更新學校

```http
POST {{baseUrl}}/developer/import/schools
```

```json
[
  {
    "school_code": "octopus-school",
    "school_name_chi": "百找余學校",
    "school_name_eng": "Octopus School"
  },
  {
    "school_code": "cuttlefish-school",
    "school_name_chi": "墨魚學校",
    "school_name_eng": "Cuttlefish School"
  }
]
```

新增成功時，系統會建立學校及其 `admin`、`super_admin` 角色，但不會自動建立管理員帳戶。同一 `school_code` 再次提交會更新學校名稱，不會建立第二間學校。HTTP `200` 表示已完成逐筆處理，不保證每筆都已儲存。

`school_code` 及 `school_name_chi` 必填，`school_name_eng` 選填。資料庫已有相同 school_code 時更新名稱，沒有時新增學校。更新不改變學校 ID、狀態或既有用戶；新學校預設啟用，並建立基本管理員角色。

一次支援 1 至 200 間學校，也可直接提交單一物件。每筆獨立處理及儲存；某筆無效或寫入失敗只回滾該筆，其他資料繼續處理。同批相同 school_code 只處理第一次出現的資料，後續同代碼資料列為失敗。JSON 最後一個欄位後不能加逗號。

#### 查看成功及失敗報告

有效的匯入請求回傳 HTTP `200`，即使部分或全部資料列失敗也相同。請查看回應中的報告：

| 欄位 | 意義 |
| --- | --- |
| `success` | 全部成功為 `true`；任何一筆失敗為 `false` |
| `total` | 本次提交的總筆數 |
| `created` | 成功新增筆數 |
| `updated` | 成功修改筆數；已有 school_code 寫入成功即計入，包含名稱相同的情況 |
| `failed` | 未儲存筆數 |
| `report` | 只在有失敗時回傳，僅列出失敗項目；全部成功時省略 |
| `report[].row` | 原始陣列中的位置，從 1 開始 |
| `report[].school_code` | 該筆學校代碼；無法取得有效代碼時為 `null` |
| `report[].success` | 固定為 `false`，表示該筆未儲存 |
| `report[].reason` | 失敗時回傳未儲存原因 |
| `requestId` | 用於查找後端日誌的請求識別碼 |

例如提交以下資料，第二筆缺少中文校名：

```json
[
  {
    "school_code": "octopus-school",
    "school_name_chi": "百找余學校",
    "school_name_eng": "Octopus School"
  },
  {
    "school_code": "cuttlefish-school",
    "school_name_eng": "Cuttlefish School"
  }
]
```

若 octopus-school 已存在且更新成功，會得到以下報告。第一筆的更新已儲存，第二筆不會儲存，也不會影響第一筆：

```json
{
  "success": false,
  "total": 2,
  "created": 0,
  "updated": 1,
  "failed": 1,
  "report": [
    { "row": 2, "school_code": "cuttlefish-school", "success": false, "reason": "school_name_chi must be a string" }
  ],
  "requestId": "請求識別碼"
}
```

空陣列、超過 200 筆或 JSON 格式錯誤仍回傳 `400`，不處理任何資料。資料庫錯誤會回傳安全的失敗原因，詳細錯誤可使用 requestId 對照後端日誌。

全部成功時不包含 `report`，例如新增一間及修改一間：

```json
{
  "success": true,
  "total": 2,
  "created": 1,
  "updated": 1,
  "failed": 0,
  "requestId": "請求識別碼"
}
```

重新提交時，依 `row` 及 `reason` 修正失敗資料，僅重送失敗的項目即可。重送後的 `row` 會依新陣列重新從 1 編號。

更新時省略 `school_name_eng` 會保留原英文名稱，傳入 `null` 或空字串則清空。舊格式 `schoolCode`、`schoolNameChi`（或 `schoolName`）及 `schoolNameEng` 仍支援；同時提供兩種格式時，以底線格式為準。以下其他操作仍以 school-a 示範，請替換為實際學校代碼。

查看全部學校及其 ID：

```http
GET {{baseUrl}}/developer/schools
```

### 2. 建立學校管理員

```http
POST {{baseUrl}}/developer/schools/school-a/import/users
```

```json
{
  "userCode": "administrator",
  "chiName": "學校管理員",
  "engName": "School Administrator",
  "role": "admin",
  "password": "YOUR_SCHOOL_ADMIN_PASSWORD",
  "isActive": true
}
```

role 可選 `admin` 或 `super_admin`。同校同名帳戶會更新資料及密碼。停用帳戶可用相同匯入請求提交完整資料，將 `isActive` 改為 `false`。

### 3. 驗證學校帳戶登入

```http
POST {{baseUrl}}/login
```

```json
{
  "schoolCode": "school-a",
  "userCode": "administrator",
  "password": "YOUR_SCHOOL_ADMIN_PASSWORD"
}
```

登入後只能管理 school-a，且目前 Cookie 已切換為學校身份。繼續平台管理前，需重新登入 Developer。

### 4. 啟用或停用學校

使用 Developer 登入後發送：

```http
PATCH {{baseUrl}}/developer/schools/school-a
```

```json
{ "status": 0 }
```

`0` 停用，`1` 啟用。停用後該校帳戶無法重新登入；一般學校身份驗證亦會檢查學校狀態，既有登入的後續請求會回傳 `401`。重新啟用本身不會更改 JWT 有效期或 session_version。

## 管理學校角色及用戶

以下操作均使用 Developer Cookie，URL 的 school-a 可替換為目標學校代碼。

### 批次新增或更新自訂角色

```http
POST {{baseUrl}}/developer/schools/school-a/import/roles
```

```json
[
  {
    "roleCode": "teacher",
    "roleName": "Class Teacher",
    "roleName_chi": "班主任"
  },
  {
    "roleCode": "coordinator",
    "roleName": "Coordinator",
    "roleName_chi": "統籌主任"
  }
]
```

URL 的 schoolCode 及每筆 roleCode 共同識別角色：本校已有相同 roleCode 時更新名稱，沒有時新增；不會修改其他學校同代碼的角色。更新保留角色 ID、用戶及 Template 授權。

| 欄位 | 規則 |
| --- | --- |
| `roleCode` | 建議明確提供；省略時由 roleName 轉小寫，空白改為底線，例如 Class Teacher 產生 class_teacher |
| `roleName` | 必填角色名稱，最多 100 字元；提供 roleCode 後，改名稱不改變代碼 |
| `roleName_chi` | 選填中文名稱，最多 100 字元，存入 role_name_chi；更新時省略會保留原值，null 或空字串清空 |

支援單一物件或一次 1 至 200 筆的陣列。每筆獨立儲存，失敗只回滾該筆，其他項目繼續處理。同批重複 roleCode 的後續項目列為失敗。admin、super_admin、developer-admin 是受保護角色，不能透過此 API 新增或更新，即使使用 Developer 帳戶亦相同。

處理完成回傳 HTTP `200`，請查看 created（新增成功）、updated（修改成功）及 failed（失敗）筆數。既有代碼寫入成功即計入 updated，包含內容相同的情況。全部成功時不包含 report，例如：

```json
{
  "success": true,
  "total": 2,
  "created": 1,
  "updated": 1,
  "failed": 0,
  "requestId": "請求識別碼"
}
```

有失敗時 success 為 false，report 只列出失敗資料；row 為原陣列位置，從 1 開始。以下為提交三筆、其中第三筆缺少 roleName 的回應範例：

```json
{
  "success": false,
  "total": 3,
  "created": 1,
  "updated": 1,
  "failed": 1,
  "report": [
    {
      "row": 3,
      "roleCode": null,
      "success": false,
      "reason": "roleName must be a string"
    }
  ],
  "requestId": "請求識別碼"
}
```

如果該筆在取得有效 roleCode 前驗證失敗，report 的 roleCode 為 null，可依 row 找回原資料。修正失敗資料後可只重送該筆。空陣列、超過 200 筆或 JSON 格式錯誤回傳 `400`，不處理任何資料；資料庫錯誤可用 requestId 對照後端日誌。

單一物件仍可使用 `{"roleCode":"teacher","roleName":"Teacher","roleName_chi":"教師"}`，成功時除了統計欄位，亦會回傳 data，包含 roleId、roleCode、roleName 及 roleName_chi。批次回應不含成功角色資料；以 `GET {{baseUrl}}/developer/schools/school-a/roles` 查看角色、中文名稱及 roleId。

### 建立或更新角色用戶

取得角色代碼後，可建立該角色的用戶：

```http
POST {{baseUrl}}/developer/schools/school-a/import/users
```

```json
{
  "userCode": "teacher-001",
  "chiName": "教師甲",
  "role": "teacher",
  "password": "YOUR_TEACHER_PASSWORD",
  "isActive": true
}
```

用 `GET {{baseUrl}}/developer/schools/school-a/users` 查看該校用戶。更新用戶沿用上述 POST，提交完整資料。

修改自訂角色名稱：

```http
PATCH {{baseUrl}}/developer/schools/school-a/update/roles
```

```json
{ "id": 123, "roleName": "Class Teacher", "roleName_chi": "班主任" }
```

將 `123` 替換為該校實際 roleId。改名不改變角色代碼。刪除未使用的自訂角色：

```http
DELETE {{baseUrl}}/developer/schools/school-a/update/roles/123
```

DELETE 根據 URL 的 `schoolCode`（此例為 school-a）及角色的數字 `id`（此例為 123）共同判斷，並非根據 roleCode。請先用 `GET {{baseUrl}}/developer/schools/school-a/roles` 取得該校角色的 `roleId`，再將它填入刪除 URL；不需要 Body。同一個角色 ID 若不屬於指定學校，回傳 `404`，不會刪除其他學校角色。

角色仍有用戶時回傳 `409`。受保護角色不能透過這些角色 API 建立、改名或刪除。目前沒有刪除學校或用戶的 API；可使用停用操作。

## 管理 Template 及學校授權

### 1. 新增或更新全平台 Template

```http
POST {{baseUrl}}/developer/import/templates
```

```json
{
  "templateCode": "tpl_activity",
  "templateName": "活動紀錄"
}
```

相同 templateCode 會更新名稱。使用 `GET {{baseUrl}}/developer/templates` 查看全部 Template。目前管理的是代碼及名稱，活動資料請使用 activity API。

### 2. 開通學校使用權

```http
PUT {{baseUrl}}/developer/schools/school-a/templates/tpl_activity
```

無需 Body；學校及 Template 必須已存在。使用 `GET {{baseUrl}}/developer/school-templates` 查看全部學校授權，或 `GET {{baseUrl}}/developer/schools/school-a/school/templates` 查看該校已開通的清單。

`GET /api/developer/school-templates` 不需要 Body，回應以 `school_code` 識別學校，不再回傳數字 `school_id`。例如：

```json
{
  "success": true,
  "data": [
    { "school_code": "octopus-school", "template_code": "tpl_activity" },
    { "school_code": "cuttlefish-school", "template_code": "tpl_academic" }
  ]
}
```

授權及撤銷的 URL 同樣使用學校代碼，例如 `/api/developer/schools/octopus-school/templates/tpl_activity`。資料庫亦以 school_code 關聯學校授權。

### 資料庫授權關係與舊資料升級

資料庫結構為 `Template → SchoolTemplate → RoleTemplate`：

- school_templates 的主鍵是 `(school_code, template_code)`。
- role_templates 的主鍵是 `(school_code, role_code, template_code)`。
- role_templates 以 `(school_code, role_code)` 外鍵指向本校角色，並以 `(school_code, template_code)` 外鍵指向學校授權。
- 刪除學校某個 Template 授權，或刪除角色時，資料庫透過 ON DELETE CASCADE 自動清除相關角色授權。

後端不再自動遷移或備份舊的 school_id／role_id 授權表。請使用目前以 school_code／role_code 關聯的資料庫；新資料庫會直接建立此結構。若仍有舊版資料庫，需另行手動遷移，或在確認資料無需保留後重建。CREATE TABLE IF NOT EXISTS 不會自動修改既有資料表，重新啟動也不會將舊表轉成新結構。

API 路徑及 JSON 格式維持相同。admin、super_admin 仍由後端自動取得本校已開通的 Template 權限，無需新增 role_templates 紀錄。

### 3. 分配角色使用權

先取得該校角色 ID，再發送：

```http
PUT {{baseUrl}}/developer/schools/school-a/roles/123/templates
```

```json
{ "templateCodes": ["tpl_activity"] }
```

這會完整替換該角色的手動 Template 清單；傳入 `[]` 清除手動授權。只能指派該校已開通的 Template，角色也必須屬於指定學校。admin、super_admin 的自動權限不受此操作影響。

#### 學校管理員撤銷老師的 Template 授權

先透過一般登入 API，以老師所屬學校的 admin 或 super_admin 帳戶登入。此操作會將目前的 Developer Cookie 切換為學校管理員身份：

```http
POST {{baseUrl}}/login
```

```json
{
  "schoolCode": "school-a",
  "userCode": "administrator",
  "password": "YOUR_SCHOOL_ADMIN_PASSWORD"
}
```

Postman 的 Authorization 選 **No Auth**，保持 Cookie jar 啟用。使用 `GET {{baseUrl}}/roles` 確認老師的 roleCode，以下以 teacher 為例；請替換為實際代碼，例如 pm_teacher。

清除該老師角色的全部 Template 授權：

```http
PUT {{baseUrl}}/roles/by-code/teacher/templates
```

Body 選 **raw → JSON**：

```json
{
  "templateCodes": []
}
```

若只要移除 tpl_activity，建議使用單項 DELETE，不需要提交其他 Template 清單，Body 選 **none**：

```http
DELETE {{baseUrl}}/roles/by-code/teacher/templates/tpl_activity
```

重新加入單一授權，Body 同樣選 **none**：

```http
PUT {{baseUrl}}/roles/by-code/teacher/templates/tpl_activity
```

上述單項操作只影響 tpl_activity，可重複執行而不產生重複授權；角色存在時，刪除尚未授權的項目也回傳 `200`。新增時 Template 必須已向本校開通。若仍使用原本完整替換清單的 PUT，例如原先有 tpl_activity 和 tpl_academic，要保留後者，則提交：

```json
{
  "templateCodes": ["tpl_academic"]
}
```

PUT 是完整替換，未列出的 Template 都會失去角色授權。保留項目也必須已向本校開通；驗證失敗時原有清單不變。

成功回傳 `200` 後，使用 `GET {{baseUrl}}/school/templates`，確認 tpl_activity 的 roleCodes 已不包含 teacher。本校所有屬於此角色的老師都會立即失去使用權，無需重新登入；以老師帳戶請求 `GET {{baseUrl}}/templates/tpl_activity` 應回傳 `403`。此操作保留學校對 tpl_activity 的開通權及其他角色授權。

學校範圍由登入身份決定，URL 不需填 schoolCode。此方法不能撤銷 admin、super_admin 的自動使用權；如需停止全校使用，應由 Developer 撤銷學校開通權。繼續執行下方平台操作前，請重新登入 Developer 帳戶。

### 4. 撤銷或刪除

撤銷單一學校的使用權，無需 Body：

```http
DELETE {{baseUrl}}/developer/schools/school-a/templates/tpl_activity
```

同步清除該校相關角色授權，其他學校不受影響。重新開通後需重新分配角色。

刪除全平台 Template，無需 Body：

```http
DELETE {{baseUrl}}/developer/templates/tpl_activity
```

此操作刪除 Template 及所有學校、角色的相關授權。

## Developer 跨校查看活動

使用 Developer Cookie 查詢，不需 Body：

```http
GET {{baseUrl}}/developer/activities?limit=50&offset=0
GET {{baseUrl}}/developer/activities?schoolCode=octopus-school
GET {{baseUrl}}/developer/activities/123
```

將 123 替換為實際活動 ID。第一個列出所有學校活動，第二個按學校篩選，第三個查看單筆。列表回傳 data、total、limit、offset；limit 預設 50、上限 200，offset 預設 0。活動回應包含 schoolCode、userCode、author、updatedBy、sourceType、title、description、details、createdAt、updatedAt。

Developer 可讀取未開通 tpl_activity 或已停用學校的活動，但每次都必須通過有效且啟用中的 Developer 身份驗證。學校帳戶不能使用此跨校 API。本版本 Developer 僅提供活動查詢；新增、修改、刪除由已開通 tpl_activity 的學校管理員執行，參見 [學校活動教學](create_account.md)。

tpl_activity 與 activity 表由後端固定對應，不在每筆活動儲存 template_code；撤銷學校授權會阻止學校存取，但保留活動資料供重新開通及平台查閱。

## 常見回應與登出

| 狀況 | 預期回應 |
| --- | --- |
| 成功登入或完成管理操作 | 200 |
| 學校或角色匯入已處理，但部分或全部資料列失敗 | 200；查看 `created`、`updated`、`failed` 及 `report[].reason` |
| 學校或角色匯入為空陣列、超過 200 筆 | 400；不處理任何資料 |
| 其他操作缺少必填欄位或格式錯誤 | 400 |
| 未登入、登入密碼錯誤或 Developer 帳戶已停用 | 401 |
| 使用學校帳戶存取 Developer 管理 API | 403 |
| 角色未屬於指定學校或指定學校不存在 | 404 |
| 刪除仍有用戶的角色 | 409 |
| 登入嘗試過多 | 429 |

登出：`POST {{baseUrl}}/logout`，無需 Body。用 `GET {{baseUrl}}/auth/me` 查看目前登入身份；此端點本身不代表 Developer 管理權限仍有效，管理 API 會另外檢查帳戶啟用狀態。

## 本機腳本：Template 授權

以下為直接操作後端資料庫的替代方式，無需先登入 Developer Cookie。請在 `backend/` 目錄執行，使用該目錄的環境設定。

### 第一步：developer 開通學校

在 `backend/` 目錄執行，先查看學校 ID：

```powershell
node scripts/template-access.js list
```

以下 `1` 只是範例，請替換成目標學校的實際 `id`：

```powershell
node scripts/template-access.js grant 1 tpl_activity "活動紀錄"
```

這會建立或更新全系統共用的 Template 名稱，並開通該學校。若 Template 已建立，可省略名稱。開通學校不會自動授權任何角色；只有開發者可透過本機腳本或 Developer API 開通，校內管理員沒有此權限。

developer 若要撤銷學校使用權，在 `backend/` 執行：

```powershell
node scripts/template-access.js revoke 1 tpl_activity
```

這會清除該校的開通紀錄及所有角色對該 Template 的授權。重新開通後，學校需重新分配角色。各校權限獨立，其他學校不受影響。

