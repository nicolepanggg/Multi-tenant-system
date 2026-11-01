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
| `roleCode` | `pm_teacher` |
| `templateCode` | `tpl_activity`，須已向本校開通 |
| `temporaryRoleId` | 暫時留空，用於成功刪除測試 |

Collection 的 Authorization 選擇 **No Auth**。有 JSON 的請求，Body 選擇 **raw → JSON**，使用 `Content-Type: application/json`。

登入後 Postman 會保存 Cookie，後續請求使用 Cookie 驗證，不需要手動填 Bearer Token。不要停用 Cookie jar，所有請求統一使用 `localhost`，不要混用 `127.0.0.1`。

開始測試未登入情況前，先清除 Postman 中 `localhost` 的舊登入 Cookie，或先呼叫 logout。

## 3. 按順序測試 routes

以下涵蓋全部學校帳戶 API；平台操作另見 [Developer 教學](developer_control.md)。測試前確認本校已開通 templateCode 指定的 Template，否則授權會回傳 `403`，管理員的 Template 清單也不會包含它。測試會修改目前連接的資料庫，請使用測試學校及角色。

依序執行；Body 欄的 A 至 I 對應下方 JSON 範例，`—` 表示選擇 **none**。第 6 步會清除測試角色的手動授權，以便驗證未授權情況。

| 順序 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- |
| 1 | GET | `{{baseUrl}}/health` | — | 200，success 為 true |
| 2 | GET | `{{baseUrl}}/auth/me` | — | 清除 Cookie 後 401 |
| 3 | POST | `{{baseUrl}}/login` | A | 200，管理員登入並設定 Cookie |
| 4 | GET | `{{baseUrl}}/auth/me` | — | 200，核對 schoolCode、userCode、role |
| 5 | POST | `{{baseUrl}}/import/roles` | B | 200，failed 為 0；依角色是否存在計入 created 或 updated |
| 6 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | E | 200，清除測試角色授權 |
| 7 | GET | `{{baseUrl}}/roles` | — | 200，記下 pm_teacher 的 roleId 及 pm_temporary 的 temporaryRoleId |
| 8 | PATCH | `{{baseUrl}}/update/roles` | C | 200，更新中英文名稱，roleCode 不變 |
| 9 | POST | `{{baseUrl}}/import/users` | D | 200，建立／更新 postman-teacher |
| 10 | GET | `{{baseUrl}}/users` | — | 200，只顯示本校用戶，包含新教師 |
| 11 | GET | `{{baseUrl}}/school/templates` | — | 200，顯示本校已開通清單，roleCodes 包含 admin、super_admin |
| 12 | GET | `{{baseUrl}}/templates` | — | 200，管理員自動取得本校已開通清單 |
| 13 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200，管理員可查看已開通 Template |
| 14 | POST | `{{baseUrl}}/logout` | — | 200，登出管理員 |
| 15 | POST | `{{baseUrl}}/login` | F | 200，登入測試教師 |
| 16 | GET | `{{baseUrl}}/templates` | — | 200，data 為 []，測試角色尚未授權 |
| 17 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 403，教師未獲角色授權 |
| 18 | GET | `{{baseUrl}}/school/templates` | — | 403，限管理員 |
| 19 | POST | `{{baseUrl}}/logout` | — | 200 |
| 20 | POST | `{{baseUrl}}/login` | A | 200，重新登入管理員 |
| 21 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | G | 200，以角色代碼分配 Template |
| 22 | PUT | `{{baseUrl}}/roles/{{roleId}}/templates` | G | 200，驗證數字 ID 路徑亦可使用 |
| 23 | GET | `{{baseUrl}}/school/templates` | — | 200，目標 Template 的 roleCodes 包含 pm_teacher |
| 24 | DELETE | `{{baseUrl}}/update/roles/{{roleId}}` | — | 409，已有教師引用此角色 |
| 25 | DELETE | `{{baseUrl}}/update/roles/{{temporaryRoleId}}` | — | 200，刪除未使用的臨時角色 |
| 26 | POST | `{{baseUrl}}/import/roles` | H | 200，updated 為 1、failed 為 1，report 只列失敗項目 |
| 27 | POST | `{{baseUrl}}/logout` | — | 200 |
| 28 | POST | `{{baseUrl}}/login` | F | 200，重新登入教師 |
| 29 | GET | `{{baseUrl}}/templates` | — | 200，包含已授權的 templateCode |
| 30 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200，教師現在可查看 |
| 31 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | E | 403，教師不能分配／清除授權 |
| 32 | POST | `{{baseUrl}}/logout` | — | 200 |
| 33 | POST | `{{baseUrl}}/login` | A | 200，重新登入管理員 |
| 34 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | I | 403，不可指派尚未開通的 Template；舊授權保留 |
| 35 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | E | 200，撤銷教師角色授權 |
| 36 | POST | `{{baseUrl}}/logout` | — | 200 |
| 37 | POST | `{{baseUrl}}/login` | F | 200 |
| 38 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 403，撤銷已生效，無需重新登入才生效 |
| 39 | POST | `{{baseUrl}}/logout` | — | 200 |
| 40 | GET | `{{baseUrl}}/auth/me` | — | 401，確認已登出 |

### 表格使用的 JSON Body

所有範例貼入 Postman 的 **raw → JSON**。變數須先填妥；roleId 及 temporaryRoleId 是數字，roleCode、templateCode 是代碼。JSON 內不要加入註解或尾隨逗號。

**A：管理員登入**

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "administrator",
  "password": "OctopusPass123!"
}
```

**B：批次建立測試角色**

```json
[
  { "roleCode": "pm_teacher", "roleName": "PM Teacher", "roleName_chi": "下午班教師" },
  { "roleCode": "pm_temporary", "roleName": "PM Temporary", "roleName_chi": "臨時角色" }
]
```

批次匯入不回傳成功角色的 ID，請在第 7 步用 GET /roles 的 data 陣列找到對應 roleCode，將 roleId 存入 Collection 變數。pm_temporary 必須沒有任何用戶或 Template 授權引用，才可在第 25 步成功刪除。

**C：修改角色名稱**

```json
{
  "id": {{roleId}},
  "roleName": "Postman Teacher",
  "roleName_chi": "測試教師"
}
```

**D：建立／更新教師帳戶**

```json
{
  "userCode": "postman-teacher",
  "chiName": "測試教師",
  "engName": "Postman Teacher",
  "role": "{{roleCode}}",
  "password": "TeacherTest123!",
  "isActive": true
}
```

再次提交 D 可驗證同校同名用戶會更新；用戶匯入目前只支援單一物件。

**E：清除角色手動授權**

```json
{ "templateCodes": [] }
```

**F：教師登入**

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "postman-teacher",
  "password": "TeacherTest123!"
}
```

**G：分配已向本校開通的 Template**

```json
{ "templateCodes": ["{{templateCode}}"] }
```

**H：逐筆失敗報告測試**

```json
[
  { "roleCode": "pm_teacher", "roleName": "Postman Teacher", "roleName_chi": "測試教師" },
  { "roleCode": "pm_invalid" }
]
```

第一筆照常儲存，第二筆缺少 roleName，不會儲存。預期回應（requestId 每次不同）：

```json
{
  "success": false,
  "total": 2,
  "created": 0,
  "updated": 1,
  "failed": 1,
  "report": [
    { "row": 2, "roleCode": null, "success": false, "reason": "roleName must be a string" }
  ],
  "requestId": "請求識別碼"
}
```

roleName 在 roleCode 之前驗證，因此此例 report 的 roleCode 為 null，請用 row 識別原資料。

**I：禁止分配未開通的 Template**

```json
{ "templateCodes": ["tpl_not_enabled_for_test"] }
```

請先確認此代碼未向本校開通；驗證失敗後，原 Template 授權清單不變。GET /templates/{{templateCode}} 的正常回應範例：

```json
{
  "success": true,
  "data": { "templateCode": "tpl_activity", "templateName": "活動紀錄" }
}
```

### 各 API 的補充說明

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

支援單一物件或一次 1 至 200 筆的陣列。以登入學校的 schoolCode 及每筆 roleCode 共同識別：同代碼更新名稱，新代碼新增角色。明確提供 roleCode 時，修改 roleName 不會改變代碼；省略 roleCode 則沿用由 roleName 產生代碼的舊方式。

```json
[
  { "roleCode": "teacher", "roleName": "Class Teacher", "roleName_chi": "班主任" },
  { "roleCode": "coordinator", "roleName": "Coordinator", "roleName_chi": "統籌主任" }
]
```

每筆獨立儲存，失敗只回滾該筆，其他項目繼續處理。相同批次重複 roleCode 時後續項目失敗；受保護的 admin、super_admin、developer-admin 不可匯入。處理完成回傳 HTTP `200`，請查看新增、修改及失敗筆數；只有失敗時才包含 report，且只列出失敗項目：

```json
{
  "success": false,
  "total": 3,
  "created": 1,
  "updated": 1,
  "failed": 1,
  "report": [
    { "row": 3, "roleCode": "invalid", "success": false, "reason": "roleName must be a string" }
  ],
  "requestId": "請求識別碼"
}
```

row 從 1 開始；created 為新增成功筆數，updated 為既有代碼寫入成功筆數（包含內容相同的情況），failed 為未儲存筆數。空陣列、超過 200 筆或 JSON 格式錯誤回傳 `400`，不處理任何資料。未登入或非管理員仍回傳 `401`／`403`。單一物件成功時另保留 data 回傳角色資料，方便既有流程取得 roleId。Developer 的指定學校角色匯入 API 也採用相同規則。

單一物件的舊格式亦可使用：

```json
{
  "roleName": "PM Teacher",
  "roleName_chi": "下午班教師"
}
```

回應的 `data.roleCode` 為 `pm_teacher`。將 `data.roleId` 填入 Collection 的 `roleId` 變數。

`roleName` 必填，用於產生角色代碼；`roleName_chi` 為選填中文名稱，存入 `roles.role_name_chi`，不影響 roleCode。新增、更新及 `GET /roles` 回應均包含 `roleName_chi`。同名角色再次匯入時，省略此欄位會保留原中文名稱，傳入 `null` 或 `""` 可清空。後端啟動時會為既有資料庫自動新增此欄位，原角色資料保留。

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
  "roleName": "Postman Teacher",
  "roleName_chi": "測試教師"
}
```

`roleId` 由 Postman 替換為數字，因此不要加引號。修改名稱後，角色代碼仍是 `pm_teacher`。

### 新增／更新教師：POST `/import/users`

```json
{
  "userCode": "postman-teacher",
  "chiName": "百找余",
  "engName": "Octopus White",
  "role": "pm_teacher",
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
| 未登入時呼叫 /roles、/users、/school/templates、/templates 或 /templates/:code | 401 |
| 未登入時匯入用戶／角色、修改／刪除角色、使用任一 PUT Template 授權路徑 | 401 |
| 教師呼叫 GET /roles | 200，只列本校角色 |
| 教師呼叫 GET /school/templates 或任一 PUT Template 授權路徑 | 403 |
| GET /templates/不存在的代碼 | 403 |
| PUT 指定不存在或屬於他校的數字 roleId | 404 |
| PUT /roles/by-code/不存在的角色/templates | 404 |
| PUT Body 為 `{"templateCodes":"tpl_activity"}` | 400，必須是陣列 |
| 角色匯入 `[]` 或超過 200 筆 | 400，不儲存任何資料 |
| 角色匯入中包含受保護角色、空名稱或無效中文名稱 | 200，該筆計入 failed，report 說明原因；其他有效項目仍儲存 |
| JSON 有尾隨逗號，例如 `{"roleName":"Test",}` | 400，整份 JSON 無法解析，不進入逐筆處理 |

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

## Template 學校管理

### 學校管理員分配角色

管理員在 Postman 登入後，使用 `GET {{baseUrl}}/school/templates` 查看該校已開通的 Template，再使用 `GET {{baseUrl}}/roles` 取得目標角色的 `roleCode`（例如 teacher）。

每個 Template 的 `roleCodes` 列出目前獲授權使用它的本校角色，例如：

```json
{
  "success": true,
  "data": [
    {
      "templateCode": "tpl_activity",
      "templateName": "活動紀錄",
      "roleCodes": ["admin", "super_admin", "teacher"]
    }
  ]
}
```

`admin` 及 `super_admin` 自動取得本校已開通的所有 Template 權限，因此即使尚未手動分配角色，`roleCodes` 也會包含這兩個角色。此清單表示角色的使用權限，不代表目前有人正在操作；不會包含其他學校的角色。此 API 限學校管理員使用。

```http
PUT {{baseUrl}}/roles/by-code/{{roleCode}}/templates
```

```json
{
  "templateCodes": ["tpl_activity"]
}
```

此請求會完整替換該角色的手動 Template 清單，傳入 `[]` 可清除手動授權。admin、super_admin 的自動權限不受此操作影響。不能指派其他學校的角色或尚未開通的 Template；失敗時原有清單保持不變。

例如角色代碼為 teacher，使用 `PUT {{baseUrl}}/roles/by-code/teacher/templates`。後端以登入帳戶的 schoolCode 及 URL 的 roleCode 共同識別角色；同代碼的其他學校角色不受影響。Postman 可新增 Collection 變數 `roleCode`，值填入目標角色代碼。舊的 `PUT {{baseUrl}}/roles/{{roleId}}/templates` 仍支援數字角色 ID，不能直接將該路徑的 roleId 換成角色代碼。

使用者登入後，`GET {{baseUrl}}/templates` 列出可使用的 Template。`admin` 及 `super_admin` 自動取得本校已開通的全部 Template；其他角色仍須個別角色授權。`GET {{baseUrl}}/templates/tpl_activity` 使用相同規則。尚未向本校開通的 Template 一律不可使用，目前沒有 Template 內容或填寫資料 API。

`admin` 及 `super_admin` 的自動權限不依賴 role_templates 紀錄；即使以 PUT 傳入 `[]` 清除手動授權，仍可使用本校已開通的 Template。撤銷學校開通權限時會立即失去使用權，重新開通則自動恢復。

## 參考文件

- [Postman Cookie 管理](https://learning.postman.com/docs/use/send-requests/response-data/cookies/)
- [Postman Collection Runner](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs)
