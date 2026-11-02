# 建立測試帳戶及 Postman 測試流程

用戶匯入支援單一 JSON、JSON 陣列及 Excel／JSON 檔案。可直接跳至 [用戶匯入操作](#user-import)、[JSON 批次輸入](#user-import-json)、[Excel／JSON 檔案上傳](#user-import-file) 或 [批次結果及驗證](#user-import-result)。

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
| `teacherToken` | 暫時留空；依測試流程的教師登入 script 自動保存 |

Collection 的 Authorization 選擇 **No Auth**。有 JSON 的請求，Body 選擇 **raw → JSON**，使用 `Content-Type: application/json`。

登入後 Postman 會保存 Cookie，後續請求使用 Cookie 驗證，不需要手動填 Bearer Token。不要停用 Cookie jar，所有請求統一使用 `localhost`，不要混用 `127.0.0.1`。

開始測試未登入情況前，先清除 Postman 中 `localhost` 的舊登入 Cookie，或先呼叫 logout。

## 3. 分階段測試流程

以下流程涵蓋學校帳戶 API；平台操作另見 [Developer 教學](developer_control.md)。先確認 templateCode 已向本校開通，並確認 tpl_not_enabled_for_test 未向本校開通。使用專用測試學校及角色，因為流程會更新帳戶、清除測試角色授權及重設密碼。

Body 欄的 A 至 K 對應下方 JSON，`—` 表示 **none**。按階段依序執行，避免在角色或用戶尚未建立前測試授權。

### 測試身份設定

為驗證「老師不用重新登入，授權變更也立即生效」，此流程同時保留管理員及教師兩份登入：

- **管理員**：Authorization 選 No Auth，啟用 Cookie jar，使用管理員登入 Cookie。
- **教師**：Authorization 選 Bearer Token，Token 填 `{{teacherToken}}`。後端會優先使用此 Token，不受管理員 Cookie 影響。
- **未登入**：Authorization 選 No Auth，並在請求 Settings 停用 Cookie jar，勿手動帶 Cookie／Authorization Header。

第一次教師登入後，在該登入請求的 Post-response script 貼上以下程式，從登入回應的 Set-Cookie 保存教師 Token（登入 JSON 本身不會回傳 Token）：

```javascript
pm.test('Teacher login succeeded', function () {
  pm.response.to.have.status(200);
  const cookie = pm.response.headers.all()
    .find(header => header.key.toLowerCase() === 'set-cookie');
  pm.expect(cookie).to.exist;
  const pair = cookie.value.split(';')[0];
  const token = decodeURIComponent(pair.slice(pair.indexOf('=') + 1));
  pm.collectionVariables.set('teacherToken', token);
});
```

登入請求本身一律用 No Auth。只有成功的教師登入請求使用上述 script；管理員登入不可使用，否則會覆蓋 teacherToken。Token 僅供此手動測試，請勿提交到版本庫或分享。

### 階段一：管理員登入及建立測試資料

登入後可隨時呼叫 `GET {{baseUrl}}/endpoints` 查看目前身份可使用的 API，不需 Body。管理員會看到學校管理 API，教師則只看到共用及一般學校 API；完整參考見 [api_list.md](api_list.md)。

| 順序 | 身份 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- | --- |
| 1 | 未登入 | GET | `{{baseUrl}}/health` | — | 200，success 為 true |
| 2 | 未登入 | GET | `{{baseUrl}}/auth/me` | — | 401 |
| 3 | 登入請求 | POST | `{{baseUrl}}/login` | A | 200，取得管理員 Cookie |
| 4 | 管理員 | GET | `{{baseUrl}}/auth/me` | — | 200，核對學校及管理員身份 |
| 5 | 管理員 | POST | `{{baseUrl}}/import/roles` | B | 200，failed 為 0 |
| 6 | 管理員 | GET | `{{baseUrl}}/roles` | — | 找到 pm_teacher、pm_temporary，保存 roleId、temporaryRoleId |
| 7 | 管理員 | PATCH | `{{baseUrl}}/update/roles` | C | 200，中英文名稱更新，roleCode 不變 |
| 8 | 管理員 | POST | `{{baseUrl}}/import/users` | D | 200，建立／更新 postman-teacher |
| 9 | 管理員 | GET | `{{baseUrl}}/users` | — | 200，只列本校用戶，教師 role 為 pm_teacher |
| 10 | 管理員 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | E | 200，清除測試角色的全部手動授權 |
| 11 | 管理員 | GET | `{{baseUrl}}/school/templates` | — | 已開通 Template 包含 admin、super_admin，但不含 pm_teacher |
| 12 | 管理員 | GET | `{{baseUrl}}/templates` | — | 200，自動取得本校已開通清單 |
| 13 | 管理員 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200 |

### 階段二：保存教師登入，驗證未授權及管理限制

| 順序 | 身份 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- | --- |
| 14 | 登入請求 | POST | `{{baseUrl}}/login` | F | 200；執行 script 保存 teacherToken |
| 15 | 教師 | GET | `{{baseUrl}}/templates` | — | 200，data 為 [] |
| 16 | 教師 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 403，角色尚未獲授權 |
| 17 | 教師 | GET | `{{baseUrl}}/school/templates` | — | 403，限管理員 |
| 18 | 教師 | DELETE | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates/{{templateCode}}` | — | 403，教師不能管理授權 |
| 19 | 登入請求 | POST | `{{baseUrl}}/login` | A | 200，Cookie 切回管理員，teacherToken 保留 |

### 階段三：授權、完整替換及即時撤銷

以下教師請求繼續使用第 14 步取得的 teacherToken，不重新登入。

| 順序 | 身份 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- | --- |
| 20 | 管理員 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates/{{templateCode}}` | — | 200，新增單項授權；重送仍 200 |
| 21 | 管理員 | GET | `{{baseUrl}}/school/templates` | — | 目標 Template 的 roleCodes 包含 pm_teacher |
| 22 | 教師 | GET | `{{baseUrl}}/templates` | — | 200，清單包含目標 Template |
| 23 | 教師 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200，原登入立即獲得使用權 |
| 24 | 管理員 | PUT | `{{baseUrl}}/roles/{{roleId}}/templates` | G | 200，驗證數字 ID 完整替換 API |
| 25 | 管理員 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | I | 403，未開通的 Template 不可指派 |
| 26 | 教師 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200，失敗的 PUT 沒有清除舊授權 |
| 27 | 管理員 | DELETE | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates/{{templateCode}}` | — | 200，只撤銷指定授權；重送仍 200 |
| 28 | 教師 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 403，原登入立即失去使用權 |
| 29 | 管理員 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 200，管理員仍有自動使用權 |

如有第二個本校已開通的 Template，可先單項授權它，再重複第 20、27 步，確認第二個 Template 的授權保持不變。

### 階段四：角色刪除及逐筆匯入報告

| 順序 | 身份 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- | --- |
| 30 | 管理員 | DELETE | `{{baseUrl}}/update/roles/{{roleId}}` | — | 409，仍有教師使用此角色 |
| 31 | 管理員 | DELETE | `{{baseUrl}}/update/roles/{{temporaryRoleId}}` | — | 200，臨時角色未被用戶使用 |
| 32 | 管理員 | POST | `{{baseUrl}}/import/roles` | H | 200，updated 為 1、failed 為 1，report 只列失敗資料 |

### 階段五：只重設密碼，確認舊登入失效

teacherToken 仍保留第 14 步的登入。不要在重設前重新登入教師，亦不要再次匯入教師帳戶，因為匯入密碼本身也會撤銷舊登入。

| 順序 | 身份 | Method | URL | Body | 預期 |
| --- | --- | --- | --- | --- | --- |
| 33 | 管理員 | PATCH | `{{baseUrl}}/users/postman-teacher/password` | J | 200，只重設密碼並撤銷教師舊登入 |
| 34 | 教師（舊 Token） | GET | `{{baseUrl}}/auth/me` | — | 401，舊登入失效 |
| 35 | 管理員 | GET | `{{baseUrl}}/auth/me` | — | 200，管理員登入不受影響 |
| 36 | 登入請求 | POST | `{{baseUrl}}/login` | F | 401，舊密碼不可登入；此失敗請求不要執行保存 Token script |
| 37 | 登入請求 | POST | `{{baseUrl}}/login` | K | 200，新密碼可登入；執行 script 更新 teacherToken |
| 38 | 教師（新 Token） | GET | `{{baseUrl}}/auth/me` | — | 200，角色及姓名保留 |
| 39 | 教師 | GET | `{{baseUrl}}/templates/{{templateCode}}` | — | 403，重設密碼不會恢復已撤銷的 Template 授權 |
| 40 | 目前 Cookie | POST | `{{baseUrl}}/logout` | — | 200，清除第 37 步的教師 Cookie |
| 41 | 未登入 | GET | `{{baseUrl}}/auth/me` | — | 401 |

最後刪除 Collection 中的 teacherToken。logout 只清除 Cookie，不會撤銷另外保存的 Bearer Token；第 34 步的失效是由重設密碼造成。重新執行整個流程時，第 8 步會把測試教師密碼重設回 D 的值，第 5 步會重新建立已刪除的臨時角色；請重新取得角色 ID。

### Template 授權操作速查

| 操作 | Method | URL | Body |
| --- | --- | --- | --- |
| 新增單項授權 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates/{{templateCode}}` | none |
| 移除單項授權 | DELETE | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates/{{templateCode}}` | none |
| 完整替換授權清單 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | `{"templateCodes":["tpl_activity"]}` |
| 清除全部手動授權 | PUT | `{{baseUrl}}/roles/by-code/{{roleCode}}/templates` | `{"templateCodes":[]}` |
| 用數字角色 ID 完整替換清單 | PUT | `{{baseUrl}}/roles/{{roleId}}/templates` | `{"templateCodes":["tpl_activity"]}` |

單項新增成功的回應範例：

```json
{
  "success": true,
  "data": {
    "roleId": 123,
    "roleCode": "teacher",
    "templateCode": "tpl_activity",
    "action": "granted"
  }
}
```

單項 DELETE 回傳相同結構，action 為 `revoked`。roleId、roleCode 及 templateCode 依實際資料回傳。DELETE 只移除角色的手動授權，不會刪除 Template 或撤銷學校開通權限。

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

批次匯入不回傳成功角色的 ID，請在第 6 步用 GET /roles 的 data 陣列找到對應 roleCode，將 roleId 存入 Collection 變數。pm_temporary 必須沒有用戶引用，才可在第 31 步成功刪除；若有手動 Template 授權，刪除角色時會自動清除。

**C：修改角色名稱**

```json
{
  "id": {{roleId}},
  "roleName": "t000001",
  "roleName_chi": "測試教師"
}
```

**D：建立／更新教師帳戶**

```json
{
  "userCode": "postman-teacher",
  "chiName": "測試教師",
  "engName": "t000001",
  "role": "{{roleCode}}",
  "password": "TeacherTest123!",
  "isActive": true
}
```

再次提交 D 可驗證同校相同 userCode 的用戶會更新；也可使用 JSON 陣列或上傳 Excel／JSON 檔案批次匯入，詳見下方用戶匯入說明。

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
  { "roleCode": "pm_teacher", "roleName": "t000001", "roleName_chi": "測試教師" },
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

**J：只重設測試教師的密碼**

```json
{
  "password": "TeacherReset123!"
}
```

**K：用重設後的新密碼登入教師**

```json
{
  "schoolCode": "{{schoolCode}}",
  "userCode": "postman-teacher",
  "password": "TeacherReset123!"
}
```

以上密碼僅供測試。J 不會改變教師角色、姓名或 Template 授權。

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
  "roleName": "t000001",
  "roleName_chi": "測試教師"
}
```

`roleId` 由 Postman 替換為數字，因此不要加引號。修改名稱後，角色代碼仍是 `pm_teacher`。

<a id="user-import"></a>

### 新增／更新教師：POST `/import/users`

完整 URL：`http://localhost:3000/api/import/users`。先以學校 admin 或 super_admin 登入，Authorization 選 **No Auth**，由 Postman 自動帶上登入 Cookie。先用 `GET /api/roles` 確認欲匯入的角色代碼已存在；以下範例使用 `pm_teacher`。

| 輸入方式 | Postman Body | 內容 |
| --- | --- | --- |
| 單一用戶 | raw → JSON | 一個用戶物件 |
| JSON 批次 | raw → JSON | 1–200 筆用戶陣列 |
| Excel／JSON 檔案 | form-data | `file` 欄位，類型 File，上傳 `.xlsx`／`.json` |

單一用戶範例：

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

<a id="user-import-json"></a>

#### JSON 批次輸入

Postman Body 選 **raw → JSON**，改為傳入陣列，每批 1–200 筆：

```json
[
  {"userCode":"postman-teacher-01","chiName":"教師甲","role":"pm_teacher","password":"TeacherTest123!","isActive":true},
  {"userCode":"postman-teacher-02","chiName":"教師乙","role":"pm_teacher","password":"TeacherTest123!"}
]
```

每筆仍須提供密碼，角色必須已存在於登入者學校。更新用戶會使該用戶原有登入失效。`isActive` 省略時預設 true，`engName` 省略時設為 null；批次不是局部修改。

<a id="user-import-file"></a>

#### Excel 或 JSON 檔案上傳

Postman Body 選 **form-data**，新增 key `file`，類型選 **File**，選取 `.xlsx` 或 `.json` 檔案。不要手動設定 Content-Type，讓 Postman 自動產生 multipart boundary；不要加入其他表單欄位。每次只上傳一個檔案，上限 2 MiB；`.json` 內容必須為上述用戶陣列，不支援舊版 `.xls`。

Excel 只讀第一個工作表，第一行使用以下欄位名稱（大小寫須相同）：

| userCode | chiName | engName | role | password | isActive |
| --- | --- | --- | --- | --- | --- |
| postman-teacher-01 | 教師甲 | Teacher A | pm_teacher | TeacherTest123! | TRUE |
| postman-teacher-02 | 教師乙 | Teacher B | pm_teacher | TeacherTest123! | FALSE |

`userCode`（亦可用 `userId`）、`chiName`、`role`、`password` 為必填欄位；`engName`、`isActive` 可省略。帳號及密碼請設為文字儲存格，保留前導零。Excel 的 `isActive` 接受 TRUE/FALSE 或 1/0，空白預設 true；JSON 則須使用布林值。空白行略過，不接受額外或重複欄位名稱。

<a id="user-import-result"></a>

#### 批次結果及驗證

批次處理完成回傳 HTTP 200，每筆獨立交易，失敗不影響其他列。回應例子：

```json
{
  "success": false,
  "total": 2,
  "created": 1,
  "updated": 0,
  "failed": 1,
  "report": [{"row": 2, "userCode": "postman-teacher-02", "success": false, "reason": "role does not exist"}],
  "requestId": "..."
}
```

`report` 只包含失敗列，全數成功時省略。JSON 行號從 1 開始；Excel 回報實際工作表行號，第一筆資料通常為第 2 行。同批重複 userCode 的後續列失敗。請測試一筆正常、一筆不存在的角色，確認正常列已儲存，失敗列未儲存；修正後只重傳失敗列。另驗證空陣列、超過 200 筆、損壞檔案及超過檔案上限均回傳 400。單一物件仍使用原有 `success`／`data` 回應格式。

### 只重設老師密碼：PATCH `/users/:userCode/password`

先以老師所屬學校的 admin 或 super_admin 登入，Postman 使用登入 Cookie，Authorization 選 **No Auth**：

```http
PATCH http://localhost:3000/api/users/t000001/password
```

Body 選 **raw → JSON**，只需提交新密碼：

```json
{
  "password": "YOUR_NEW_PASSWORD"
}
```

userCode 已在 URL，不需再填姓名、角色或啟用狀態。API 只更新 password_hash、update_at 及用於撤銷登入的 session_version；額外提交其他個人資料不會修改它們。

成功回應：

```json
{
  "success": true,
  "data": {
    "userCode": "t000001",
    "message": "Password reset; existing sessions revoked"
  }
}
```

只可重設本校一般用戶；不存在或只屬於其他學校的帳戶回傳 `404`，受保護管理員帳戶回傳 `403`，空密碼或格式錯誤回傳 `400`。未登入回傳 `401`，老師自行呼叫此管理 API 回傳 `403`。

驗證方式：先保留老師的舊登入 Cookie，以管理員使用另一個 Cookie jar 重設密碼；老師的舊登入再呼叫 `/auth/me` 應回傳 `401`。舊密碼登入應失敗，新密碼登入後應可正常查看自己的資料及獲授權 Template。其他用戶及學校的登入不受影響。

後端啟動會自動為既有 users 表新增 session_version 欄位。密碼重設後必須重新登入；透過用戶匯入或本機建立帳戶腳本更新密碼，也會使該帳戶舊登入失效。此 API 不會實際重設帳戶密碼，直到你送出 PATCH 請求。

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

#### 1. 登入老師所屬學校的管理員

使用該校的 admin 或 super_admin 帳戶。Postman 的 Authorization 選 **No Auth**，Body 選 **raw → JSON**，保持 Cookie jar 啟用。以下完整網址也可用 `{{baseUrl}}`（`http://localhost:3000/api`）替代前綴。

```http
POST http://localhost:3000/api/login
```

```json
{
  "schoolCode": "octopus-school",
  "userCode": "administrator",
  "password": "YOUR_SCHOOL_ADMIN_PASSWORD"
}
```

請替換為實際學校、管理員帳戶及密碼。登入成功後，Postman 會自動帶上登入 Cookie。

#### 2. 確認已開通的 Template 及老師角色

```http
GET http://localhost:3000/api/school/templates
```

```http
GET http://localhost:3000/api/roles
```

兩個 GET 均無需 Body。確認 tpl_activity 已在學校開通清單中，並取得老師所屬角色的 roleCode。以下以 teacher 為例；若老師的角色是 pm_teacher，請改用 pm_teacher。可用 `GET /api/users` 確認老師帳戶的 role。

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

#### 3. 授權給老師角色

```http
PUT http://localhost:3000/api/roles/by-code/teacher/templates/tpl_activity
```

新增單一授權不需 Body，Postman 選 **none**。只加入 tpl_activity，不影響該角色其他 Template 授權。再次提交相同請求仍回傳 `200`，不會建立重複授權。

移除單一授權也不需 Body：

```http
DELETE http://localhost:3000/api/roles/by-code/teacher/templates/tpl_activity
```

只移除 tpl_activity；其他 Template 及其他學校授權保留。即使該角色原本沒有這項手動授權，也回傳 `200`。角色不存在時回傳 `404`。admin、super_admin 的自動權限不受移除手動授權影響。

#### 完整替換授權清單（保留原有 API）

如果需要一次設定角色的完整清單，使用不含 templateCode 的路徑：

```http
PUT http://localhost:3000/api/roles/by-code/teacher/templates
```

此時 Body 選 **raw → JSON**：

```json
{
  "templateCodes": ["tpl_activity"]
}
```

此請求會完整替換該角色的手動 Template 清單，傳入 `[]` 可清除手動授權。admin、super_admin 的自動權限不受此操作影響。不能指派其他學校的角色或尚未開通的 Template；失敗時原有清單保持不變。

授權會套用到本校所有屬於 teacher 角色的老師，而非只套用到某一個帳戶。如果需保留其他 Template，請把要保留的全部代碼一併列出，例如：

```json
{
  "templateCodes": ["tpl_activity", "tpl_academic"]
}
```

兩個 Template 都必須已向本校開通。

後端以登入帳戶的 schoolCode 及 URL 的 roleCode 共同識別角色；同代碼的其他學校角色不受影響。Postman 可新增 Collection 變數 `roleCode`，值填入目標角色代碼。舊的 `PUT {{baseUrl}}/roles/{{roleId}}/templates` 仍支援以數字角色 ID 完整替換清單，不能直接將該路徑的 roleId 換成角色代碼。

#### 4. 驗證授權結果

PUT 成功回傳 `200` 後，再使用 `GET /api/school/templates`，確認 tpl_activity 的 roleCodes 包含 teacher。授權立即生效，已登入的老師不需重新登入。

要從老師身份驗證，可使用老師現有 Cookie，或切換為老師帳戶登入，呼叫 `GET /api/templates` 應看到 tpl_activity，`GET /api/templates/tpl_activity` 應回傳 `200`。在同一個 Postman Cookie jar 切換登入會取代管理員身份；繼續管理操作前需重新登入管理員。

使用者登入後，`GET {{baseUrl}}/templates` 列出可使用的 Template。`admin` 及 `super_admin` 自動取得本校已開通的全部 Template；其他角色仍須個別角色授權。`GET {{baseUrl}}/templates/tpl_activity` 使用相同規則。尚未向本校開通的 Template 一律不可使用，活動資料請使用 activity API。

`admin` 及 `super_admin` 的自動權限不依賴 role_templates 紀錄；即使以 PUT 傳入 `[]` 清除手動授權，仍可使用本校已開通的 Template。撤銷學校開通權限時會立即失去使用權，重新開通則自動恢復。

## 活動資料 API：tpl_activity

先確認本校已開通 tpl_activity，並以學校 admin 或 super_admin 登入。一般老師只有獲角色授權後才能查看本校全部活動；新增、修改及刪除限學校管理員。

新增活動，Body 選 raw → JSON：

```http
POST {{baseUrl}}/import/activities
```

```json
{
  "titleEn": "Reading Day",
  "titleZh": "閱讀日",
  "sourceType": "manual",
  "descriptionEn": "School reading event",
  "descriptionZh": "全校閱讀活動",
  "academicYear": "2026/27",
  "period": "1",
  "details": { "venue": "禮堂", "date": "2026-11-20" }
}
```

成功回傳 201。將 `data.id` 存為 Collection 變數 `activityId`，另將 `data.activityCode` 存為 `activityCode`。activityCode 是後端自動產生的 UUID，修改活動名稱後保持不變。URL 仍使用數字 activityId，不可直接替換成 UUID。

schoolCode、author、updatedBy 自動由登入身份填入，不需提交；活動已沒有 userCode 欄位。修改時保留 author，updatedBy 記錄最後修改帳戶。details 為 JSON 物件，回應會還原為物件。

titleEn 必填，最多 255 字元。titleZh、descriptionEn、descriptionZh 選填，預設空字串，各最多 10000 字元。academicYear、period 選填，省略時預設空字串；提供時須為非空字串，各最多 100 字元。sourceType 預設 manual，details 預設 {}。舊 title／description 輸入仍接受為英文欄位別名，新請求請使用新名稱。完整規則見 [API reference](api_list.md#活動資料tpl_activity)。

可在新增請求的 Post-response script 保存兩個識別值：

```javascript
pm.test('Activity created', function () {
  pm.response.to.have.status(201);
  const data = pm.response.json().data;
  pm.collectionVariables.set('activityId', data.id);
  pm.collectionVariables.set('activityCode', data.activityCode);
});
```

查詢本校活動（均不需 Body）：

```http
GET {{baseUrl}}/activities?limit=50&offset=0
GET {{baseUrl}}/activities/{{activityId}}
```

列表回傳 data、total、limit、offset，依 id 由新到舊排序；傳入其他學校的 schoolCode 不會改變本校查詢範圍，直接查其他學校活動 ID 回傳 404。

修改業務欄位，未提供的欄位保留；details 為完整替換，不是合併：

```http
PATCH {{baseUrl}}/activities/{{activityId}}
```

```json
{ "titleEn": "Reading Week", "titleZh": "閱讀週", "details": { "venue": "圖書館" } }
```

永久刪除本校指定活動，不需 Body：

```http
DELETE {{baseUrl}}/activities/{{activityId}}
```

成功回傳 200；如果 activity_list 尚有參與紀錄，回傳 409，須先移除參與紀錄。

### 活動與參與名單的資料表關係

activity 儲存活動資料，activity_list 儲存學生參與紀錄。兩表各自保留自增 id 主鍵，以 `(school_code, activity_code)` 複合外鍵連接；activity_list 的 activity_code 與對應活動相同，不再儲存 activity_id。school_code 不是單獨 UNIQUE，同校可以有多筆參與紀錄。

必須先有活動及同校帳戶，才可新增參與紀錄；`UNIQUE (school_code, activity_code, user_code)` 限制同一帳戶每個活動只能加入一次。名單建立不需審批。submissionStatus 表示學生成果的 draft／submitted；status 表示評分階段：0 未評分、1 評分草稿、2 待審、3 已發布。

### 在 Postman 管理參與名單

沿用新增活動時保存的 `activityCode`。所有操作須本校已開通 tpl_activity，登入角色亦須有使用權，包括學生角色。管理員先設定老師角色的工作流程權限（不會自動授予 tpl_activity）：

```http
PUT {{baseUrl}}/activity/roles/teacher/permissions
```

```json
{ "permissions": ["manage", "grade", "submit"] }
```

manage 可建立名單、指定填寫者及刪除未提交草稿；grade 可評分及退回成果；submit 可提交分數。admin／super_admin 自動具有這三項權限。

```http
GET {{baseUrl}}/activities/by-code/{{activityCode}}/participants?limit=50&offset=0
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants
```

POST 的 raw JSON（將 s001 換成現存本校帳戶）：

```json
{ "userCode": "s001" }
```

成功回傳 201，將 data.id 存為 `participantId`；重複加入為 409，活動或本校帳戶不存在為 404。

```http
PATCH {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}
```

先切換為 s001 學生登入，PATCH 儲存成果草稿：

```json
{ "impression": "活動後的感想", "media": "/uploads/photo.jpg" }
```

兩個欄位均為最多 10000 字元的字串，會去除首尾空白；省略保留，空字串清空。media 仍是連結／路徑文字，未提供檔案上傳。老師不能因有評分權便修改學生內容；如需代填，由有 manage 權限者在草稿階段指定額外帳戶：

```http
PUT {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/contributors
```

```json
{ "userCodes": ["helper01"] }
```

學生本人或指定帳戶完成後提交（無 Body）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-content
```

感想／media 至少一項非空才可提交。提交後鎖定內容及指定填寫者名單。切換為有 grade 權限老師，再 PATCH 同一筆紀錄儲存分數：

```json
{ "score": 80 }
```

score 必須是 JSON 安全整數；老師不可評自己的紀錄。儲存後 status=1。不能直接提交 status，亦不能同時修改內容和分數。

管理員可在評分提交前指定審批老師；只有被指定的人可以審批，老師角色本身不代表可批准全部紀錄：

```http
PUT {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approvers
```

```json
{ "userCodes": ["teacher02", "teacher03"] }
```

有 submit 權限老師提交評分（無 Body）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/submit-grade
```

有指定審批人時 status=2；管理員未指定審批人時直接 status=3。提交者不可同時為審批人，提交後分數及審批名單鎖定。

切換成每位指定審批老師，各自提交批准（無 Body 或可選 comment）：

```http
POST {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}/approve
```

全部批准才成為 status=3。駁回使用 `/reject`，Body 為 `{"comment":"請重核分數"}`，原因必填；紀錄回到 status=1。重新提交會建立全新審批輪次，不沿用上輪批准。

需要學生修改成果時，有 grade 權限老師呼叫 `/return-content`，Body 為 `{"comment":"請補充內容"}`。只可在 status=0/1 退回；status=2 須先駁回，或由原提交者呼叫 `/withdraw-grade` 撤回。退回成果後學生重新提交，老師須重新儲存分數。已發布紀錄目前不可重開。

GET 單筆路徑可查看審批歷史。展示清單使用 `GET .../participants?published=true`，只顯示 status=3，但仍需登入及 tpl_activity。一般帳戶只能讀自己／指定填寫／指定審批的紀錄及已發布紀錄；管理員或有工作流程權限角色可查看本校全部。

```http
DELETE {{baseUrl}}/activities/by-code/{{activityCode}}/participants/{{participantId}}
```

DELETE 須 manage 權限，只可刪除 status=0 且 submissionStatus=draft 的名單，否則 409。不需 Body，成功為 200，重複刪除為 404。測試時確認學生不能改分數、老師不能自行移除審批人、提交後鎖定、跨校操作為 404、撤銷學校開通後管理員亦為 403。完整規則見 [活動參與名單 API](api_list.md#活動參與名單tpl_activity)。

後端啟動會自動升級舊資料，保留活動代碼、參與者及內容。首次加入工作流程時，舊 status 存入 legacy_status，紀錄回到 status=0、submissionStatus=draft，須重新提交及評分；後續啟動不重設已升級紀錄。

建議測試：未登入 GET 得到 401 → 本校未開通或老師角色未授權時 GET 得到 403 → 開通及分配角色後 GET 得到 200 → 老師 POST／PATCH／DELETE 得到 403 → 其他學校管理員查此 ID 得到 404 → 撤銷角色或學校授權後原登入立即失去存取權。撤銷授權不刪除活動資料，重新開通後仍可查看；一般老師需重新分配角色授權。DELETE 活動本身則會永久刪除紀錄。

活動列表可用 API 目錄 `GET /api/endpoints` 查到，但實際查詢仍須通過 tpl_activity 權限檢查。此版本沒有活動前端畫面。

## 參考文件

- [Postman Cookie 管理](https://learning.postman.com/docs/use/send-requests/response-data/cookies/)
- [Postman Collection Runner](https://learning.postman.com/latest-v-12/docs/tests-and-scripts/running-collections/intro-to-collection-runs)
